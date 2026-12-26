/* =========================================
   ESSENCE - Perfumería de Lujo
   JavaScript Principal (conectado a API Oracle)
   ========================================= */

const API_URL = 'http://localhost:3000/api';

const SIZE_MULTIPLIERS = {
    30: 0.7,
    50: 1,
    100: 1.5
};
const DEFAULT_SIZE = 50;
const WHATSAPP_NUMBER = '34600000000';
const ITEMS_PER_PAGE = 8;

let productos = [];
let carrito = [];
let categoriaActual = 'todos';
let ordenActual = 'featured';
let currentPage = 1;
let modalSelectedSize = DEFAULT_SIZE;
let modalCurrentProductId = null;

function getPriceForSize(producto, size = DEFAULT_SIZE) {
    if (producto.preciosPorTamano && producto.preciosPorTamano[size] != null) {
        return Number(producto.preciosPorTamano[size]);
    }
    const multiplier = SIZE_MULTIPLIERS[size] || 1;
    return Math.round(producto.precio * multiplier);
}

function loadCarrito() {
    try {
        const raw = JSON.parse(localStorage.getItem('essence_carrito'));
        if (!Array.isArray(raw)) return [];
        return raw
            .filter(item => item && typeof item.id === 'number' && Number(item.cantidad) > 0)
            .filter(item => productos.some(p => p.id === item.id))
            .map(item => ({
                id: item.id,
                size: SIZE_MULTIPLIERS[item.size] ? Number(item.size) : DEFAULT_SIZE,
                cantidad: Number(item.cantidad)
            }));
    } catch {
        return [];
    }
}

function saveCarrito() {
    localStorage.setItem('essence_carrito', JSON.stringify(carrito));
}

function normalizeText(text) {
    return (text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

// Elementos del DOM con null safety
const productsGrid = document.getElementById('productsGrid');
const cartBtn = document.getElementById('cartBtn');
const cartSidebar = document.getElementById('cartSidebar');
const cartBackdrop = document.getElementById('cartBackdrop');
const closeCart = document.getElementById('closeCart');
const cartItemsContainer = document.getElementById('cartItems');
const cartCountEl = document.querySelector('.cart-count');
const cartTotalEl = document.getElementById('cartTotal');
const checkoutBtn = document.getElementById('checkoutBtn');
const categoryBtns = document.querySelectorAll('.category-btn');
const sortSelect = document.getElementById('sort');
const searchBtn = document.querySelector('.search-btn');
const searchOverlay = document.getElementById('searchOverlay');
const closeSearch = document.getElementById('closeSearch');
const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');
const productModal = document.getElementById('productModal');
const closeModal = document.getElementById('closeModal');
const menuToggle = document.getElementById('menuToggle');
const navLinks = document.querySelector('.nav-links');
const navbar = document.getElementById('navbar');
const modalAddBtn = document.getElementById('modalAddBtn');
const paginationContainer = document.getElementById('pagination');
const qtyMinus = document.getElementById('qtyMinus');
const qtyPlus = document.getElementById('qtyPlus');
const qtyInput = document.getElementById('qtyInput');

async function cargarProductos() {
    if (productsGrid) {
        productsGrid.innerHTML =
            '<p style="grid-column:1/-1;text-align:center;color:var(--color-text-light);padding:40px 0;">Cargando fragancias...</p>';
    }
    try {
        const res = await fetch(`${API_URL}/productos`);
        if (!res.ok) throw new Error(`Error HTTP ${res.status}`);
        productos = await res.json();
        return true;
    } catch (err) {
        console.error('Error conectando con la API de Oracle:', err);
        if (productsGrid) {
            productsGrid.innerHTML =
                '<p style="grid-column:1/-1;text-align:center;color:var(--color-text-light);padding:40px 0;">No se pudo conectar con la base de datos. Verifica que el servidor (node server.js) esté activo.</p>';
        }
        showNotify('No se pudo cargar el catálogo desde el servidor.');
        return false;
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    setupEventListeners();
    setupNavbarScroll();
    const ok = await cargarProductos();
    if (ok) {
        carrito = loadCarrito();
        renderProducts();
    }
    updateCartUI();
});

function formatPrice(valor) {
    return new Intl.NumberFormat('es-ES', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2
    }).format(valor);
}

function renderProducts() {
    if (!productsGrid) return;

    const featuredOnly = productsGrid.dataset.featuredOnly === 'true';

    let filtrados = productos.filter(p => {
        if (categoriaActual === 'todos') {
            return featuredOnly ? p.destacado : true;
        }
        return p.categoria === categoriaActual;
    });

    if (ordenActual === 'price-asc') {
        filtrados.sort((a, b) => a.precio - b.precio);
    } else if (ordenActual === 'price-desc') {
        filtrados.sort((a, b) => b.precio - a.precio);
    } else if (ordenActual === 'name') {
        filtrados.sort((a, b) => a.nombre.localeCompare(b.nombre));
    } else {
        filtrados.sort((a, b) => b.destacado - a.destacado);
    }

    const totalPages = Math.ceil(filtrados.length / ITEMS_PER_PAGE) || 1;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    const pageItems = filtrados.slice(start, start + ITEMS_PER_PAGE);

    productsGrid.innerHTML = pageItems.map(p => `
        <article class="product-card" data-id="${p.id}">
            <div class="product-img">
                ${p.destacado ? '<span class="product-badge">Destacado</span>' : ''}
                <img src="${p.imagen}" alt="${p.nombre}" loading="lazy">
            </div>
            <div class="product-info">
                <span class="product-category">${p.categoria}</span>
                <h3 class="product-title">${p.nombre}</h3>
                <span class="product-concentration">${p.concentracion} · ${DEFAULT_SIZE} ml</span>
                <div class="product-footer">
                    <span class="product-price">${formatPrice(p.precio)}</span>
                    <button type="button" class="btn-quick-add" data-id="${p.id}" aria-label="Añadir ${p.nombre} al carrito">Añadir</button>
                </div>
            </div>
        </article>
    `).join('');

    document.querySelectorAll('.product-card').forEach(card => {
        card.addEventListener('click', () => {
            const id = parseInt(card.dataset.id, 10);
            openProductModal(id);
        });
    });

    document.querySelectorAll('.btn-quick-add').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = parseInt(btn.dataset.id, 10);
            addToCart(id, 1, DEFAULT_SIZE);
            showNotify(`Añadido al carrito (${DEFAULT_SIZE} ml)`);
        });
    });

    renderPagination(totalPages, filtrados.length);
}

function renderPagination(totalPages, totalItems) {
    if (!paginationContainer) return;
    paginationContainer.innerHTML = '';

    const start = (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const end = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);
    if (totalItems > 0) {
        const info = document.createElement('div');
        info.className = 'pagination-info';
        info.textContent = `Mostrando ${start} - ${end} de ${totalItems}`;
        paginationContainer.appendChild(info);
    }

    if (totalPages <= 1) return;

    for (let i = 1; i <= totalPages; i++) {
        const btn = document.createElement('button');
        btn.textContent = i;
        if (i === currentPage) btn.classList.add('active');
        btn.addEventListener('click', () => {
            currentPage = i;
            renderProducts();
            window.scrollTo({
                top: productsGrid ? productsGrid.offsetTop - 100 : 0,
                behavior: 'smooth'
            });
        });
        paginationContainer.appendChild(btn);
    }
}

function openProductModal(id) {
    if (!productModal) return;
    const producto = productos.find(p => p.id === id);
    if (!producto) return;

    modalCurrentProductId = producto.id;
    modalSelectedSize = DEFAULT_SIZE;

    const modalImg = document.getElementById('modalImg');
    const modalTitle = document.getElementById('modalTitle');
    const modalCategory = document.getElementById('modalCategory');
    const modalConcentration = document.getElementById('modalConcentration');
    const modalPrice = document.getElementById('modalPrice');
    const modalDesc = document.getElementById('modalDesc');
    const noteSalida = document.getElementById('noteSalida');
    const noteCorazon = document.getElementById('noteCorazon');
    const noteFondo = document.getElementById('noteFondo');

    if (modalImg) { modalImg.src = producto.imagen; modalImg.alt = producto.nombre; }
    if (modalTitle) modalTitle.textContent = producto.nombre;
    if (modalCategory) modalCategory.textContent = producto.categoria;
    if (modalConcentration) modalConcentration.textContent = producto.concentracion;
    if (modalPrice) modalPrice.textContent = formatPrice(getPriceForSize(producto, modalSelectedSize));
    if (modalDesc) modalDesc.textContent = producto.descripcion;
    if (noteSalida) noteSalida.textContent = producto.notas.salida;
    if (noteCorazon) noteCorazon.textContent = producto.notas.corazon;
    if (noteFondo) noteFondo.textContent = producto.notas.fondo;
    if (modalAddBtn) modalAddBtn.dataset.id = producto.id;
    if (qtyInput) qtyInput.value = 1;

    document.querySelectorAll('.size-btn').forEach(btn => {
        btn.classList.toggle('active', Number(btn.dataset.size) === modalSelectedSize);
    });

    productModal.classList.add('active');
    syncBodyScroll();
}

function closeProductModal() {
    if (!productModal) return;
    productModal.classList.remove('active');
    syncBodyScroll();
}

function closeSearchOverlay() {
    if (!searchOverlay) return;
    searchOverlay.classList.remove('active');
    if (searchInput) searchInput.value = '';
    if (searchResults) searchResults.innerHTML = '';
    syncBodyScroll();
}

function syncBodyScroll() {
    const locked =
        (productModal && productModal.classList.contains('active')) ||
        (cartSidebar && cartSidebar.classList.contains('active')) ||
        (searchOverlay && searchOverlay.classList.contains('active'));
    document.body.style.overflow = locked ? 'hidden' : '';
}

function setupEventListeners() {
    categoryBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            categoryBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            categoriaActual = btn.dataset.category;
            currentPage = 1;
            renderProducts();
        });
    });

    if (sortSelect) {
        sortSelect.addEventListener('change', (e) => {
            ordenActual = e.target.value;
            currentPage = 1;
            renderProducts();
        });
    }

    if (cartBtn) cartBtn.addEventListener('click', toggleCart);
    if (closeCart) closeCart.addEventListener('click', toggleCart);
    if (cartBackdrop) cartBackdrop.addEventListener('click', toggleCart);
    if (checkoutBtn) checkoutBtn.addEventListener('click', finalizarCompra);

    if (productModal) {
        productModal.addEventListener('click', (e) => {
            if (e.target === productModal) closeProductModal();
        });
    }
    if (closeModal) closeModal.addEventListener('click', closeProductModal);

    document.querySelectorAll('.size-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            modalSelectedSize = Number(btn.dataset.size) || DEFAULT_SIZE;
            document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const producto = productos.find(p => p.id === modalCurrentProductId);
            const modalPrice = document.getElementById('modalPrice');
            if (producto && modalPrice) {
                modalPrice.textContent = formatPrice(getPriceForSize(producto, modalSelectedSize));
            }
        });
    });

    if (modalAddBtn) {
        modalAddBtn.addEventListener('click', () => {
            const id = parseInt(modalAddBtn.dataset.id, 10);
            const qty = qtyInput ? Math.max(1, Math.floor(Number(qtyInput.value) || 1)) : 1;
            if (qtyInput) qtyInput.value = qty;
            addToCart(id, qty, modalSelectedSize);
            closeProductModal();
            showNotify(`Producto agregado al carrito (${modalSelectedSize} ml)`);
            toggleCart();
        });
    }

    if (qtyMinus && qtyInput) {
        qtyMinus.addEventListener('click', () => {
            const val = Math.max(1, Math.floor(Number(qtyInput.value) || 1));
            if (val > 1) qtyInput.value = val - 1;
        });
    }
    if (qtyPlus && qtyInput) {
        qtyPlus.addEventListener('click', () => {
            const val = Math.max(1, Math.floor(Number(qtyInput.value) || 1));
            qtyInput.value = val + 1;
        });
    }

    if (searchBtn && searchOverlay && closeSearch && searchInput && searchResults) {
        searchBtn.addEventListener('click', () => {
            searchOverlay.classList.add('active');
            syncBodyScroll();
            searchInput.focus();
        });
        closeSearch.addEventListener('click', closeSearchOverlay);
        searchOverlay.addEventListener('click', (e) => {
            if (e.target === searchOverlay) closeSearchOverlay();
        });
        searchInput.addEventListener('input', (e) => {
            const term = normalizeText(e.target.value.trim());
            if (term.length < 2) {
                searchResults.innerHTML = '';
                return;
            }
            const resultados = productos.filter(p =>
                normalizeText(p.nombre).includes(term) ||
                normalizeText(p.categoria).includes(term) ||
                normalizeText(p.concentracion).includes(term) ||
                normalizeText(p.descripcion).includes(term) ||
                normalizeText(p.notas.salida).includes(term) ||
                normalizeText(p.notas.corazon).includes(term) ||
                normalizeText(p.notas.fondo).includes(term)
            );
            if (resultados.length === 0) {
                searchResults.innerHTML = '<div class="search-empty">No se encontraron fragancias.</div>';
                return;
            }
            searchResults.innerHTML = resultados.map(p => `
                <div class="search-item">
                    <strong>${p.nombre}</strong> - ${formatPrice(p.precio)}
                </div>
            `).join('');
            searchResults.querySelectorAll('.search-item').forEach((item, idx) => {
                item.addEventListener('click', () => {
                    openProductModal(resultados[idx].id);
                    closeSearchOverlay();
                });
            });
        });
    }

    if (menuToggle && navLinks) {
        menuToggle.addEventListener('click', () => {
            navLinks.classList.toggle('active');
        });
        navLinks.querySelectorAll('a').forEach(link => {
            link.addEventListener('click', () => {
                navLinks.classList.remove('active');
            });
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (productModal && productModal.classList.contains('active')) {
            closeProductModal();
        }
        if (searchOverlay && searchOverlay.classList.contains('active')) {
            closeSearchOverlay();
        }
        if (cartSidebar && cartSidebar.classList.contains('active')) {
            cartSidebar.classList.remove('active');
            if (cartBackdrop) cartBackdrop.classList.remove('active');
            syncBodyScroll();
        }
        if (navLinks && navLinks.classList.contains('active')) {
            navLinks.classList.remove('active');
        }
    });

    const contactForm = document.getElementById('contactForm');
    const formSuccess = document.getElementById('formSuccess');
    if (contactForm) {
        contactForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = contactForm.querySelector('button[type="submit"]');
            const originalText = submitBtn ? submitBtn.textContent : 'Enviar mensaje';
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Enviando...';
            }

            const formData = new FormData(contactForm);
            const name = formData.get('name');
            const email = formData.get('email');

            // Guarda el cliente también en Oracle si aún no existe
            if (email) {
                fetch(`${API_URL}/clientes`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        nombre_completo: name || 'Cliente Contacto',
                        email,
                        suscrito_newsletter: 0
                    })
                }).catch(() => {});
            }

            const accessKey = formData.get('access_key');
            if (!accessKey || accessKey === 'TU_ACCESS_KEY') {
                showNotify('Configura tu access_key de Web3Forms para enviar correos reales.');
                contactForm.style.display = 'none';
                if (formSuccess) formSuccess.style.display = 'block';
                return;
            }
            try {
                const res = await fetch(contactForm.action, {
                    method: 'POST',
                    body: formData
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    contactForm.style.display = 'none';
                    if (formSuccess) formSuccess.style.display = 'block';
                } else {
                    showNotify('No se pudo enviar el mensaje. Intenta nuevamente.');
                }
            } catch {
                showNotify('Error de conexión al enviar el mensaje.');
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = originalText;
                }
            }
        });
    }

    const newsletterForm = document.getElementById('newsletterForm');
    if (newsletterForm) {
        newsletterForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const emailInput = newsletterForm.querySelector('input');
            const email = emailInput ? emailInput.value.trim() : '';
            if (!email) return;

            try {
                const res = await fetch(`${API_URL}/clientes`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        nombre_completo: 'Suscriptor Club ESSENCE',
                        email,
                        suscrito_newsletter: 1
                    })
                });
                const data = await res.json();
                if (res.ok) {
                    showNotify(`Gracias por suscribirte con ${email}.`);
                    newsletterForm.reset();
                } else {
                    showNotify(data.error || 'No se pudo completar la suscripción.');
                }
            } catch {
                showNotify('Error de conexión con el servidor.');
            }
        });
    }
}

function toggleCart() {
    if (!cartSidebar || !cartBackdrop) return;
    cartSidebar.classList.toggle('active');
    cartBackdrop.classList.toggle('active');
    syncBodyScroll();
}

function addToCart(id, qty = 1, size = DEFAULT_SIZE) {
    const producto = productos.find(p => p.id === id);
    if (!producto) return;

    const validQty = Math.max(1, Math.floor(Number(qty) || 1));
    const validSize = SIZE_MULTIPLIERS[size] ? Number(size) : DEFAULT_SIZE;
    const existente = carrito.find(item => item.id === id && item.size === validSize);
    if (existente) {
        existente.cantidad += validQty;
    } else {
        carrito.push({ id: producto.id, size: validSize, cantidad: validQty });
    }

    saveCarrito();
    updateCartUI();
}

function removeFromCart(id, size = DEFAULT_SIZE) {
    carrito = carrito.filter(item => !(item.id === id && item.size === size));
    saveCarrito();
    updateCartUI();
}

function changeQty(id, size, delta) {
    const item = carrito.find(i => i.id === id && i.size === size);
    if (!item) return;
    item.cantidad += delta;
    if (item.cantidad <= 0) removeFromCart(id, size);
    else {
        saveCarrito();
        updateCartUI();
    }
}

function getCartItemsWithDetails() {
    return carrito
        .map(item => {
            const producto = productos.find(p => p.id === item.id);
            if (!producto) return null;
            const size = SIZE_MULTIPLIERS[item.size] ? item.size : DEFAULT_SIZE;
            return {
                ...producto,
                size,
                precio: getPriceForSize(producto, size),
                cantidad: item.cantidad
            };
        })
        .filter(Boolean);
}

function updateCartUI() {
    if (!cartItemsContainer || !cartTotalEl || !cartCountEl) return;

    const detailedItems = getCartItemsWithDetails();
    const totalItems = detailedItems.reduce((sum, item) => sum + item.cantidad, 0);
    cartCountEl.textContent = totalItems;

    if (detailedItems.length === 0) {
        cartItemsContainer.innerHTML = `
            <div style="text-align:center;color:var(--color-text-light);padding:50px 0;font-weight:300;">
                <p>Tu carrito está vacío</p>
                <p style="font-size:0.9rem;opacity:0.7">Descubre nuestras fragancias</p>
            </div>
        `;
        cartTotalEl.textContent = formatPrice(0);
        return;
    }

    cartItemsContainer.innerHTML = detailedItems.map(item => `
        <div class="cart-item">
            <div class="cart-item-img">
                <img src="${item.imagen}" alt="${item.nombre}">
            </div>
            <div class="cart-item-info">
                <div class="cart-item-title">${item.nombre} · ${item.size} ml</div>
                <span class="cart-item-price">${formatPrice(item.precio)}</span>
                <div class="cart-item-qty">
                    <button onclick="changeQty(${item.id}, ${item.size}, -1)" aria-label="Disminuir cantidad de ${item.nombre} ${item.size} ml">-</button>
                    <span>${item.cantidad}</span>
                    <button onclick="changeQty(${item.id}, ${item.size}, 1)" aria-label="Aumentar cantidad de ${item.nombre} ${item.size} ml">+</button>
                </div>
                <button class="remove-item" onclick="removeFromCart(${item.id}, ${item.size})">Eliminar</button>
            </div>
        </div>
    `).join('');

    const total = detailedItems.reduce((sum, item) => sum + item.precio * item.cantidad, 0);
    cartTotalEl.textContent = formatPrice(total);
}

function finalizarCompra() {
    const detailedItems = getCartItemsWithDetails();
    if (detailedItems.length === 0) {
        showNotify('Tu carrito está vacío');
        return;
    }
    const total = detailedItems.reduce((sum, item) => sum + item.precio * item.cantidad, 0);
    const lineas = detailedItems.map(item =>
        `• ${item.nombre} (${item.size} ml) x${item.cantidad} — ${formatPrice(item.precio * item.cantidad)}`
    );
    const mensaje = `Hola, quiero realizar el siguiente pedido en ESSENCE:\n\n${lineas.join('\n')}\n\nTotal: ${formatPrice(total)}`;
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(mensaje)}`;

    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    showNotify(`Abriendo WhatsApp con tu pedido (${formatPrice(total)})...`);
    carrito = [];
    localStorage.removeItem('essence_carrito');
    updateCartUI();
    toggleCart();
}

let notifyTimer = null;
function showNotify(msg) {
    let notify = document.querySelector('.notify');
    if (!notify) {
        notify = document.createElement('div');
        notify.className = 'notify';
        document.body.appendChild(notify);
    }
    notify.textContent = msg;
    notify.style.display = 'block';
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => { notify.style.display = 'none'; }, 3000);
}

function setupNavbarScroll() {
    window.addEventListener('scroll', () => {
        if (navbar) {
            if (window.scrollY > 50) navbar.classList.add('scrolled');
            else navbar.classList.remove('scrolled');
        }
    });
}

window.changeQty = changeQty;
window.removeFromCart = removeFromCart;