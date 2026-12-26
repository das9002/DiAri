/* =========================================
   ESSENCE - Perfumería de Lujo
   Backend API REST (Node.js + Express + Oracle)
   ========================================= */

require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const oracledb = require('oracledb');

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

const app = express();
app.use(cors());
app.use(express.json());

const ROOT_DIR = path.join(__dirname, '..');
console.log('Sirviendo archivos desde:', ROOT_DIR);

app.use(express.static(ROOT_DIR, { extensions: ['html'] }));

// Rutas directas de respaldo si algo pide la URL sin .html
app.get('/html/productos', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'html', 'productos.html'));
});

app.get('/html/contacto', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'html', 'contacto.html'));
});

const dbConfig = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectString: process.env.DB_CONNECT_STRING
};

// 1. Obtener catálogo completo (producto + categoria + precios)
app.get('/api/productos', async (req, res) => {
    let connection;
    try {
        connection = await oracledb.getConnection(dbConfig);
        const result = await connection.execute(`
            SELECT
                p.id_producto,
                p.nombre,
                c.slug AS categoria,
                p.concentracion,
                p.nota_salida,
                p.nota_corazon,
                p.nota_fondo,
                p.descripcion,
                p.imagen_url,
                p.destacado,
                pr.tamano_ml,
                pr.precio,
                pr.stock,
                pr.es_predeterminado
            FROM producto p
            INNER JOIN categoria c ON c.id_categoria = p.id_categoria
            INNER JOIN precios pr  ON pr.id_producto = p.id_producto
            WHERE p.activo = 1
              AND c.activa = 1
              AND pr.vigente = 1
            ORDER BY p.id_producto, pr.tamano_ml
        `);

        const mapa = new Map();
        for (const row of result.rows) {
            if (!mapa.has(row.ID_PRODUCTO)) {
                mapa.set(row.ID_PRODUCTO, {
                    id: row.ID_PRODUCTO,
                    nombre: row.NOMBRE,
                    categoria: row.CATEGORIA,
                    concentracion: row.CONCENTRACION,
                    precio: Number(row.PRECIO),
                    preciosPorTamano: {},
                    stockPorTamano: {},
                    notas: {
                        salida: row.NOTA_SALIDA,
                        corazon: row.NOTA_CORAZON,
                        fondo: row.NOTA_FONDO
                    },
                    descripcion: row.DESCRIPCION,
                    imagen: row.IMAGEN_URL,
                    destacado: row.DESTACADO === 1
                });
            }

            const prod = mapa.get(row.ID_PRODUCTO);
            prod.preciosPorTamano[row.TAMANO_ML] = Number(row.PRECIO);
            prod.stockPorTamano[row.TAMANO_ML] = Number(row.STOCK);
            if (row.ES_PREDETERMINADO === 1) {
                prod.precio = Number(row.PRECIO);
            }
        }

        res.json(Array.from(mapa.values()));
    } catch (err) {
        console.error('Error en GET /api/productos:', err);
        res.status(500).json({ error: 'Error al consultar productos en Oracle' });
    } finally {
        if (connection) {
            try { await connection.close(); } catch (e) { console.error(e); }
        }
    }
});

// 2. Obtener categorías activas
app.get('/api/categorias', async (req, res) => {
    let connection;
    try {
        connection = await oracledb.getConnection(dbConfig);
        const result = await connection.execute(`
            SELECT id_categoria, slug, nombre, descripcion
            FROM categoria
            WHERE activa = 1
            ORDER BY id_categoria
        `);
        res.json(result.rows);
    } catch (err) {
        console.error('Error en GET /api/categorias:', err);
        res.status(500).json({ error: 'Error al consultar categorías en Oracle' });
    } finally {
        if (connection) {
            try { await connection.close(); } catch (e) { console.error(e); }
        }
    }
});

// 3. Obtener lugares de entrega (boutique oficial y domicilios por cliente)
app.get('/api/lugares-entrega', async (req, res) => {
    const idCliente = req.query.id_cliente ? Number(req.query.id_cliente) : null;
    let connection;
    try {
        connection = await oracledb.getConnection(dbConfig);
        const sql = idCliente
            ? `SELECT id_lugar, id_cliente, alias, tipo_entrega, direccion, ciudad,
                      provincia_estado, codigo_postal, pais, referencia,
                      costo_envio, envio_gratis_desde, es_principal
               FROM lugares_entrega
               WHERE activo = 1 AND (id_cliente = :idCliente OR tipo_entrega = 'boutique')
               ORDER BY es_principal DESC, id_lugar`
            : `SELECT id_lugar, id_cliente, alias, tipo_entrega, direccion, ciudad,
                      provincia_estado, codigo_postal, pais, referencia,
                      costo_envio, envio_gratis_desde, es_principal
               FROM lugares_entrega
               WHERE activo = 1 AND tipo_entrega = 'boutique'
               ORDER BY id_lugar`;

        const binds = idCliente ? { idCliente } : {};
        const result = await connection.execute(sql, binds);
        res.json(result.rows);
    } catch (err) {
        console.error('Error en GET /api/lugares-entrega:', err);
        res.status(500).json({ error: 'Error al consultar lugares de entrega' });
    } finally {
        if (connection) {
            try { await connection.close(); } catch (e) { console.error(e); }
        }
    }
});

// 4. Registrar cliente (newsletter o formulario de contacto)
app.post('/api/clientes', async (req, res) => {
    const {
        nombre_completo,
        email,
        telefono = null,
        suscrito_newsletter = 1
    } = req.body;

    if (!email || !email.trim()) {
        return res.status(400).json({ error: 'El correo electrónico es obligatorio' });
    }

    let connection;
    try {
        connection = await oracledb.getConnection(dbConfig);
        const result = await connection.execute(
            `INSERT INTO cliente (nombre_completo, email, telefono, suscrito_newsletter)
             VALUES (:nombre, :email, :telefono, :newsletter)
             RETURNING id_cliente INTO :id_cliente`,
            {
                nombre: (nombre_completo || 'Suscriptor Club ESSENCE').trim(),
                email: email.trim().toLowerCase(),
                telefono: telefono ? telefono.trim() : null,
                newsletter: suscrito_newsletter ? 1 : 0,
                id_cliente: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            },
            { autoCommit: true }
        );

        res.status(201).json({
            ok: true,
            id_cliente: result.outBinds.id_cliente[0],
            mensaje: 'Cliente registrado correctamente'
        });
    } catch (err) {
        if (err.errorNum === 1) {
            return res.status(409).json({ error: 'Este correo ya está registrado' });
        }
        console.error('Error en POST /api/clientes:', err);
        res.status(500).json({ error: 'Error al guardar el cliente en Oracle' });
    } finally {
        if (connection) {
            try { await connection.close(); } catch (e) { console.error(e); }
        }
    }
});

// 5. Registrar lugar de entrega para un cliente
app.post('/api/lugares-entrega', async (req, res) => {
    const {
        id_cliente,
        alias = 'Domicilio',
        tipo_entrega = 'domicilio',
        direccion,
        ciudad,
        provincia_estado = null,
        codigo_postal,
        pais = 'España',
        referencia = null,
        es_principal = 1
    } = req.body;

    if (!id_cliente || !direccion || !ciudad || !codigo_postal) {
        return res.status(400).json({
            error: 'id_cliente, direccion, ciudad y codigo_postal son obligatorios'
        });
    }

    let connection;
    try {
        connection = await oracledb.getConnection(dbConfig);
        const result = await connection.execute(
            `INSERT INTO lugares_entrega
                (id_cliente, alias, tipo_entrega, direccion, ciudad, provincia_estado, codigo_postal, pais, referencia, es_principal)
             VALUES
                (:id_cliente, :alias, :tipo_entrega, :direccion, :ciudad, :provincia_estado, :codigo_postal, :pais, :referencia, :es_principal)
             RETURNING id_lugar INTO :id_lugar`,
            {
                id_cliente: Number(id_cliente),
                alias: alias.trim(),
                tipo_entrega,
                direccion: direccion.trim(),
                ciudad: ciudad.trim(),
                provincia_estado: provincia_estado ? provincia_estado.trim() : null,
                codigo_postal: codigo_postal.trim(),
                pais: pais.trim(),
                referencia: referencia ? referencia.trim() : null,
                es_principal: es_principal ? 1 : 0,
                id_lugar: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
            },
            { autoCommit: true }
        );

        res.status(201).json({
            ok: true,
            id_lugar: result.outBinds.id_lugar[0],
            mensaje: 'Lugar de entrega guardado correctamente'
        });
    } catch (err) {
        console.error('Error en POST /api/lugares-entrega:', err);
        res.status(500).json({ error: 'Error al guardar el lugar de entrega' });
    } finally {
        if (connection) {
            try { await connection.close(); } catch (e) { console.error(e); }
        }
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Servidor ESSENCE activo en http://localhost:${PORT}`);
});