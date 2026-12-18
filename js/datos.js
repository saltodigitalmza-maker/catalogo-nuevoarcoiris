/* Capa de datos: Supabase (producción) o navegador (modo demo).
   Expone window.Datos y utilidades de precio/formato. */
(function () {
  const C = window.CONFIG || {};
  const MODO = C.SUPABASE_URL && C.SUPABASE_ANON_KEY ? "supabase" : "demo";
  const BUCKET = "productos";
  const MAX_FOTOS = 5;

  /* ---------- utilidades ---------- */
  const fmt = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
  const plata = (n) => fmt.format(Math.round(Number(n) || 0));

  function precioFinal(p) {
    const base = Number(p.precio) || 0;
    const v = Number(p.descuento_valor) || 0;
    if (p.descuento_tipo === "porcentaje") return Math.max(0, base * (1 - Math.min(v, 100) / 100));
    if (p.descuento_tipo === "monto") return Math.max(0, base - v);
    return base;
  }
  function tieneDescuento(p) {
    return (p.descuento_tipo === "porcentaje" || p.descuento_tipo === "monto") && Number(p.descuento_valor) > 0 && precioFinal(p) < Number(p.precio);
  }
  function porcentaje(p) {
    const base = Number(p.precio) || 0;
    if (!base || !tieneDescuento(p)) return 0;
    return Math.round((1 - precioFinal(p) / base) * 100);
  }
  const sinPrecio = (p) => !(Number(p.precio) > 0);
  const agotado = (p) => !!(p && p.agotado);
  /* Puntaje de popularidad: suma de unidades pedidas, donde cada pedido "pesa" menos con el tiempo
     (memoria de unos 30 días). Así el catálogo aprende solo qué se pide más ahora. */
  const MEMORIA_DIAS = 30;
  function puntaje(p) {
    const pop = Number(p.popularidad) || 0;
    if (!pop) return 0;
    const at = p.popularidad_at ? Date.parse(p.popularidad_at) : Date.now();
    return pop * Math.exp(-(Date.now() - at) / (MEMORIA_DIAS * 864e5));
  }
  /* ---------- contraseña segura ---------- */
  const REGLAS_CLAVE = [
    ["largo", "Al menos 8 caracteres", (c) => c.length >= 8],
    ["mayus", "Una letra mayúscula", (c) => /[A-ZÁÉÍÓÚÑ]/.test(c)],
    ["minus", "Una letra minúscula", (c) => /[a-záéíóúñ]/.test(c)],
    ["numero", "Un número", (c) => /\d/.test(c)],
    ["signo", "Un signo (por ejemplo ? . @ ! # $ %)", (c) => /[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ\s]/.test(c)]
  ];
  const revisarClave = (c) => REGLAS_CLAVE.map(([id, texto, ok]) => ({ id, texto, ok: ok(String(c || "")) }));
  const claveSegura = (c) => revisarClave(c).every((r) => r.ok);

  /* ---------- mensaje del pedido (personalizable en Ajustes) ---------- */
  const MENSAJE_PREDETERMINADO = [
    "¡Hola Nuevo Arco Iris! 🌈 Quiero hacer este pedido:",
    "",
    "{productos}",
    "",
    "Ahorro: {ahorro}",
    "*Total: {total}*",
    "",
    "Nombre completo: {nombre}",
    "Entrega: {entrega}",
    "Dirección: {direccion}",
    "Comentario: {comentario}",
    "",
    "¡Gracias!"
  ].join("\n");
  const DATOS_MENSAJE = ["productos", "total", "ahorro", "nombre", "entrega", "direccion", "comentario"];
  /* Reemplaza {dato} por su valor. Si una línea usa un dato vacío (por ejemplo, sin comentario), esa línea no se envía. */
  function armarMensaje(plantilla, v) {
    const texto = String(plantilla || "").trim() ? String(plantilla) : MENSAJE_PREDETERMINADO;
    const lineas = [];
    for (const linea of texto.replace(/\r/g, "").split("\n")) {
      const usados = [...linea.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => DATOS_MENSAJE.includes(k));
      if (usados.some((k) => !String(v[k] ?? "").trim())) continue;
      lineas.push(linea.replace(/\{(\w+)\}/g, (m, k) => (DATOS_MENSAJE.includes(k) ? String(v[k] ?? "") : m)));
    }
    return lineas.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const sumarPedido = (p, cant) => ({ ...p, pedidos: (Number(p.pedidos) || 0) + cant, popularidad: puntaje(p) + cant, popularidad_at: new Date().toISOString() });
  const ahorro = (p) => (tieneDescuento(p) ? Number(p.precio) - precioFinal(p) : 0);
  const soloDigitos = (s) => String(s || "").replace(/\D/g, "");

  function el(tag, attrs, ...hijos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const h of hijos.flat()) if (h != null && h !== false) e.append(h instanceof Node ? h : String(h));
    return e;
  }

  /* Achica la foto en el navegador antes de subirla (máx 1400 px, JPEG). */
  async function comprimir(file, max = 1400, calidad = 0.82, cuadrada = false) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
      const W = img.naturalWidth, H = img.naturalHeight;
      // recorte al centro para que todas las fotos de producto sean cuadradas
      const L = Math.min(W, H), sx = cuadrada ? (W - L) / 2 : 0, sy = cuadrada ? (H - L) / 2 : 0, sw = cuadrada ? L : W, sh = cuadrada ? L : H;
      const k = Math.min(1, max / Math.max(sw, sh));
      const c = document.createElement("canvas");
      c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return await new Promise((ok) => c.toBlob(ok, "image/jpeg", calidad));
    } finally { URL.revokeObjectURL(url); }
  }

  const PORTADA = { movil: { ancho: 1080, alto: 810 }, escritorio: { ancho: 1920, alto: 640 } };
  // Portada fija del sitio: se muestra mientras no se suba otra desde el panel.
  const PORTADA_FIJA = { movil: "img/portada-celular.jpg?v=3", escritorio: "img/portada-computadora.jpg?v=3" };
  const esEjemplo = (u) => u === undefined || u === null || String(u).startsWith("data:image/svg+xml");

  // Productos de Nuevo Arco Iris. Vista de prueba: precios y pedidos SIMULADOS.
  const EJEMPLOS = () => [
    {"id": "na-comunion-nenas", "titulo": "Souvenir nena de Comunión", "categoria": "Comuniones", "descripcion": "Muñequita de porcelana fría hecha a mano, con vestido blanco y detalles en dorado. Un recuerdo para que cada invitado se lleve a casa.\n\n• Personalizable: color y peinado de pelo, vestido y accesorio (rosario, biblia o corona).\n• Altura aproximada: 10 cm.\n• Precio por unidad.\n• Se hacen por encargo: consultá la demora por WhatsApp antes de tu evento.", "precio": 6900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/comunion-nenas-1.jpg", "img/productos/comunion-nenas-2.jpg"], "activo": true, "destacado": true, "orden": 1, "pedidos": 38, "popularidad": 38},
    {"id": "na-comunion-nene", "titulo": "Souvenir nene de Comunión en reclinatorio", "categoria": "Comuniones", "descripcion": "Nene de porcelana fría arrodillado en su reclinatorio, con la biblia abierta y el cáliz dorado al frente.\n\n• Personalizable: color de pelo y tono de piel.\n• Altura aproximada: 10 cm.\n• Precio por unidad.\n• Se hacen por encargo: consultá la demora por WhatsApp antes de tu evento.", "precio": 7900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/comunion-nene-1.jpg"], "activo": true, "destacado": false, "orden": 2, "pedidos": 14, "popularidad": 14},
    {"id": "na-vela-cruz", "titulo": "Vela cruz con cáliz", "categoria": "Comuniones", "descripcion": "Vela artesanal con forma de cruz, cáliz en relieve y hostia con detalles dorados. Ideal como souvenir o para la mesa principal.\n\n• Color marfil.\n• Altura aproximada: 11 cm.\n• Precio por unidad.", "precio": 3900, "descuento_tipo": "porcentaje", "descuento_valor": 10, "imagenes": ["img/productos/vela-cruz-1.jpg"], "activo": true, "destacado": true, "orden": 3, "pedidos": 26, "popularidad": 26},
    {"id": "na-globos-comunion", "titulo": "Globo Mi Primera Comunión 45 cm", "categoria": "Comuniones", "descripcion": "Globo metalizado redondo con paloma, cáliz y la frase “Mi Primera Comunión”.\n\n• Medida: 45 cm (18\").\n• Colores: celeste o rosa.\n• Se puede inflar con helio o con aire.", "precio": 2900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/globos-comunion-1.jpg"], "activo": true, "destacado": false, "orden": 4, "pedidos": 19, "popularidad": 19},
    {"id": "na-corona-perlas", "titulo": "Corona y vincha de perlas", "categoria": "Comuniones", "descripcion": "Coronita de perlas y flores blancas con moño de cinta y cruz, y vincha de perlas al tono. Completan el look del gran día.\n\n• Se venden juntas o por separado (consultanos).\n• Talle único, ajustable.", "precio": 12500, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/corona-perlas-1.jpg"], "activo": true, "destacado": false, "orden": 5, "pedidos": 9, "popularidad": 9},
    {"id": "na-accesorios-comunion", "titulo": "Limosnera, estola y moño de Comunión", "categoria": "Comuniones", "descripcion": "Set de accesorios en raso blanco: limosnera con puntilla, estola con flecos y moño para el brazo, todos con cruz dorada.\n\n• Se pueden pedir por separado.\n• Color blanco.", "precio": 16900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/accesorios-comunion-1.jpg"], "activo": true, "destacado": false, "orden": 6, "pedidos": 6, "popularidad": 6},
    {"id": "na-torta-nena-comunion", "titulo": "Adorno de torta nena de Comunión", "categoria": "Adorno de tortas", "descripcion": "Figura de porcelana fría para la torta, con vestido de raso, rosario y corona de flores. La hacemos parecida a la protagonista.\n\n• Personalizable: pelo, ojos, vestido y accesorios.\n• Altura aproximada: 15 cm.\n• Se hacen por encargo: consultá la demora por WhatsApp antes de tu evento.", "precio": 18500, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/torta-nena-comunion-1.jpg"], "activo": true, "destacado": true, "orden": 7, "pedidos": 21, "popularidad": 21},
    {"id": "na-topper-comunion", "titulo": "Topper Mi Primera Comunión dorado", "categoria": "Adorno de tortas", "descripcion": "Set de toppers en acrílico espejado dorado: cáliz con rayos y letras “Mi Primera Comunión” con cruz. Le da a la torta un terminado elegante.\n\n• Incluye 2 piezas.\n• Se puede personalizar con el nombre.", "precio": 8900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/topper-comunion-1.jpg"], "activo": true, "destacado": false, "orden": 8, "pedidos": 11, "popularidad": 11},
    {"id": "na-toppers-autos", "titulo": "Toppers Autos de carrera x2", "categoria": "Adorno de tortas", "descripcion": "Dos toppers con palito para la torta: auto de Fórmula 1 y auto con banderas a cuadros. Impresos en cartulina gruesa, embolsados.\n\n• Incluye 2 toppers.\n• Se puede personalizar con nombre y edad.", "precio": 4500, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/toppers-autos-1.jpg"], "activo": true, "destacado": false, "orden": 9, "pedidos": 8, "popularidad": 8},
    {"id": "na-abejitas", "titulo": "Souvenir abejita de porcelana fría", "categoria": "Cumpleaños", "descripcion": "Abejitas hechas a mano con coronita de flores y tarrito de miel. Un souvenir tierno para cumples de temática abejita.\n\n• Altura aproximada: 8 cm.\n• Precio por unidad.\n• Se hacen por encargo: consultá la demora por WhatsApp antes de tu evento.", "precio": 4800, "descuento_tipo": "porcentaje", "descuento_valor": 15, "imagenes": ["img/productos/abejitas-1.jpg"], "activo": true, "destacado": true, "orden": 10, "pedidos": 33, "popularidad": 33},
    {"id": "na-globos-abejita", "titulo": "Set de globos Abejita", "categoria": "Cumpleaños", "descripcion": "Sets de globos para ambientar el cumple de abejita: flor de colores con estrellas o combinación con globos negros y amarillos. También hay globos mylar y burbuja de la misma temática.\n\n• Set flor: 5 piezas.\n• Set panal: 9 piezas.\n• Se inflan con helio o con aire.", "precio": 6500, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/globos-abejita-1.jpg", "img/productos/globos-abejita-2.jpg", "img/productos/globos-abejita-3.jpg"], "activo": true, "destacado": true, "orden": 11, "pedidos": 17, "popularidad": 17},
    {"id": "na-platos-abejita", "titulo": "Platos y vela Abejita", "categoria": "Cumpleaños", "descripcion": "Platos de papel con diseño de panal, girasoles y abejitas, en dos tamaños, y vela decorativa al tono para la torta.\n\n• Platos de 23 cm y de 18 cm, por 6 unidades.\n• La vela se vende aparte.", "precio": 3200, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/platos-abejita-1.jpg"], "activo": true, "destacado": false, "orden": 12, "pedidos": 10, "popularidad": 10},
    {"id": "na-roseton-abejita", "titulo": "Rosetón decorativo Abejita", "categoria": "Cumpleaños", "descripcion": "Rosetón de papel crepé negro y amarillo con la abejita al centro. Ideal para la pared de la mesa dulce.\n\n• Diámetro aproximado: 60 cm.\n• Se puede personalizar con nombre y edad.", "precio": 13900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/roseton-abejita-1.jpg"], "activo": true, "destacado": false, "orden": 13, "pedidos": 5, "popularidad": 5},
    {"id": "na-globos-autos", "titulo": "Set de globos Autos de carrera", "categoria": "Cumpleaños", "descripcion": "Sets de globos para cumples de autos: ruedas, banderas a cuadros o estrellas, combinados con globos de látex.\n\n• 5 globos de 12\" + 2 globos mylar por set.\n• Se inflan con helio o con aire.", "precio": 6900, "descuento_tipo": "monto", "descuento_valor": 900, "imagenes": ["img/productos/globos-autos-1.jpg"], "activo": true, "destacado": false, "orden": 14, "pedidos": 15, "popularidad": 15},
    {"id": "na-platos-autos", "titulo": "Platos Autos de carrera x6", "categoria": "Cumpleaños", "descripcion": "Platos de papel con diseño de rueda, bandera a cuadros y auto de carrera. Combinan con toda la línea Carrera.\n\n• 6 unidades por paquete.\n• 23 cm.", "precio": 3200, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/platos-autos-1.jpg"], "activo": true, "destacado": false, "orden": 15, "pedidos": 7, "popularidad": 7},
    {"id": "na-guirnalda-carrera", "titulo": "Guirnalda banderines Carrera", "categoria": "Cumpleaños", "descripcion": "Guirnalda de banderines a cuadros o con ruedas, para colgar en la mesa o en la pared.\n\n• 7 banderines por paquete.\n• Incluye cinta para colgar.", "precio": 2800, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/guirnalda-carrera-1.jpg"], "activo": true, "destacado": false, "orden": 16, "pedidos": 6, "popularidad": 6},
    {"id": "na-mantel-carrera", "titulo": "Mantel Carrera 137 × 183 cm", "categoria": "Cumpleaños", "descripcion": "Mantel plástico descartable a cuadros blanco y negro o rojo con banderas.\n\n• Medida: 137 × 183 cm.\n• Fácil de limpiar.", "precio": 2600, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/mantel-carrera-1.jpg"], "activo": true, "destacado": false, "orden": 17, "pedidos": 4, "popularidad": 4},
    {"id": "na-roseton-f1", "titulo": "Rosetón decorativo Fórmula 1", "categoria": "Cumpleaños", "descripcion": "Rosetón de papel crepé rojo, blanco y negro con el auto de Fórmula 1 al centro.\n\n• Diámetro aproximado: 60 cm.\n• Se puede personalizar con nombre y edad.", "precio": 13900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/roseton-f1-1.jpg"], "activo": true, "destacado": false, "orden": 18, "pedidos": 3, "popularidad": 3, "agotado": true},
    {"id": "na-cajas-kraft", "titulo": "Caja kraft con visor", "categoria": "Cumpleaños", "descripcion": "Caja de cartón kraft con ventana festoneada y manija. Para tortas, cajitas de golosinas o regalos.\n\n• Tres medidas: chica, mediana y grande.\n• Precio desde (caja chica).", "precio": 1600, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/cajas-kraft-1.jpg"], "activo": true, "destacado": false, "orden": 19, "pedidos": 12, "popularidad": 12},
    {"id": "na-ositos-bautismo", "titulo": "Souvenir osito en canastita", "categoria": "Bautismo", "descripcion": "Vela con forma de osito dentro de una canastita tejida, con viruta dorada. Un recuerdo delicado para el bautismo.\n\n• Altura aproximada: 9 cm.\n• Precio por unidad.\n• Se puede agregar tarjetita con nombre y fecha.\n• Se hacen por encargo: consultá la demora por WhatsApp antes de tu evento.", "precio": 5200, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/ositos-bautismo-1.jpg"], "activo": true, "destacado": true, "orden": 20, "pedidos": 24, "popularidad": 24},
    {"id": "na-novios", "titulo": "Adorno de torta novios divertidos", "categoria": "Bodas", "descripcion": "Novios de porcelana fría en escenas divertidas: la novia levantando pesas, el novio a upa y más. Los hacemos parecidos a ustedes.\n\n• Personalizable: pelo, ropa, accesorios y escena.\n• Altura aproximada: 18 cm.\n• Se hacen por encargo: consultá la demora por WhatsApp antes de tu evento.", "precio": 28000, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/novios-1.jpg"], "activo": true, "destacado": true, "orden": 21, "pedidos": 9, "popularidad": 9},
    {"id": "na-vinchas-perlas", "titulo": "Vinchas de perlas", "categoria": "Bodas", "descripcion": "Vinchas doradas con perlas, flores y strass, para la novia, el cortejo o las invitadas.\n\n• Tres modelos.\n• Precio por unidad.", "precio": 7900, "descuento_tipo": "ninguno", "descuento_valor": 0, "imagenes": ["img/productos/vinchas-perlas-1.jpg"], "activo": true, "destacado": false, "orden": 22, "pedidos": 7, "popularidad": 7},
  ].map((p) => ({ ...p, popularidad_at: new Date().toISOString() }));

  /* ---------- modo demo (navegador) ---------- */
  const LS = {
    leer(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
  };
  const K_PROD = "na_demo_productos_v5", K_AJ = "na_demo_ajustes_v1", K_SES = "na_demo_sesion_v1", K_CLAVE = "na_demo_clave_v1", K_CORREO = "na_demo_correo_v1";
  let memoria = null; // por si localStorage no está disponible

  const demo = {
    async productos({ todos } = {}) {
      let lista = LS.leer(K_PROD, null) || memoria;
      if (!lista) { lista = EJEMPLOS(); memoria = lista; LS.guardar(K_PROD, lista); }
      lista = [...lista].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
      return todos ? lista : lista.filter((p) => p.activo !== false);
    },
    async guardarProducto(p) {
      const lista = await demo.productos({ todos: true });
      if (!p.id) { p.id = "p-" + Date.now().toString(36); p.orden = lista.length + 1; lista.push(p); }
      else { const i = lista.findIndex((x) => x.id === p.id); if (i >= 0) lista[i] = { ...lista[i], ...p }; else lista.push(p); }
      memoria = lista;
      if (!LS.guardar(K_PROD, lista)) throw new Error("El navegador no tiene más espacio para fotos en modo demo. Probá con menos fotos o conectá Supabase.");
      return p;
    },
    async marcarAgotado(id, valor) {
      await demo.guardarProducto({ id, agotado: !!valor });
    },
    async borrarProducto(id) {
      const lista = (await demo.productos({ todos: true })).filter((p) => p.id !== id);
      memoria = lista; LS.guardar(K_PROD, lista);
    },
    async subirFoto(file, max = 1400, cuadrada = false) {
      const blob = await comprimir(file, Math.min(max, 1100), 0.72, cuadrada);
      return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
    },
    async borrarFoto() {},
    async ajustes() {
      const a = { orden_automatico: true, whatsapp: C.WHATSAPP, instagram: C.INSTAGRAM, texto_envio: "Envíos en Mendoza. Coordinamos día y horario por WhatsApp.", direccion: "", alias_pago: "arcoiris.fiesta.na", titular_pago: "Molina Carolina", ...LS.leer(K_AJ, {}) };
      if (esEjemplo(a.portada_movil)) a.portada_movil = PORTADA_FIJA.movil;
      if (esEjemplo(a.portada_escritorio)) a.portada_escritorio = PORTADA_FIJA.escritorio;
      return a;
    },
    async guardarAjustes(a) {
      if (!LS.guardar(K_AJ, a)) throw new Error("El navegador no tiene más espacio en modo demo. Probá con una imagen más liviana.");
      return a;
    },
    async ingresar(usuario, clave) {
      if (usuario.trim().toLowerCase() === "admin" && clave === LS.leer(K_CLAVE, "nuevoarcoiris")) { LS.guardar(K_SES, { usuario: "admin" }); try { sessionStorage.setItem(K_SES, "1"); } catch {} return true; }
      throw new Error("Usuario o contraseña incorrectos.");
    },
    async salir() { try { localStorage.removeItem(K_SES); } catch {} },
    async sesion() { return LS.leer(K_SES, null); },
    async cambiarClave(actual, nueva) {
      if (actual !== LS.leer(K_CLAVE, "nuevoarcoiris")) throw new Error("La contraseña actual no es correcta.");
      LS.guardar(K_CLAVE, nueva);
    },
    async correo() { return LS.leer(K_CORREO, ""); },
    async cambiarCorreo(email) { LS.guardar(K_CORREO, email); return "guardado"; },
    async recuperarClave() { throw new Error("En la vista de prueba no se envían correos. En el sitio real te llega un link para crear una contraseña nueva."); },
    alRecuperar() {},
    async nuevaClave(c) { LS.guardar(K_CLAVE, c); },
    async registrarPedido(items) {
      const lista = await demo.productos({ todos: true });
      const m = new Map(items.map((i) => [i.id, Math.max(0, Math.min(20, i.cant | 0))]));
      memoria = lista.map((p) => (m.get(p.id) ? sumarPedido(p, m.get(p.id)) : p));
      LS.guardar(K_PROD, memoria);
    },
    async restaurarEjemplos() { memoria = EJEMPLOS(); LS.guardar(K_PROD, memoria); }
  };

  /* ---------- modo Supabase ---------- */
  let sb = null;
  const cliente = () => (sb ||= window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY));
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const urlPanel = () => location.href.split("#")[0].split("?")[0];
  const rutaDe = (url) => { const m = String(url).split(`/object/public/${BUCKET}/`); return m[1] ? decodeURIComponent(m[1].split("?")[0]) : null; };

  const nube = {
    async productos({ todos } = {}) {
      let q = cliente().from("productos").select("*").order("orden", { ascending: true }).order("creado", { ascending: false });
      if (!todos) q = q.eq("activo", true);
      return ok(await q);
    },
    async guardarProducto(p) {
      const fila = {
        titulo: p.titulo, descripcion: p.descripcion, categoria: p.categoria || null,
        precio: Number(p.precio) || 0, descuento_tipo: p.descuento_tipo || "ninguno",
        descuento_valor: Number(p.descuento_valor) || 0, imagenes: (p.imagenes || []).slice(0, MAX_FOTOS),
        activo: p.activo !== false, destacado: !!p.destacado, agotado: !!p.agotado, orden: Number(p.orden) || 0
      };
      if (p.id) return ok(await cliente().from("productos").update(fila).eq("id", p.id).select().single());
      return ok(await cliente().from("productos").insert(fila).select().single());
    },
    async marcarAgotado(id, valor) {
      return ok(await cliente().from("productos").update({ agotado: !!valor }).eq("id", id).select("id, agotado").single());
    },
    async borrarProducto(id, imagenes = []) {
      ok(await cliente().from("productos").delete().eq("id", id));
      const rutas = imagenes.map(rutaDe).filter(Boolean);
      if (rutas.length) await cliente().storage.from(BUCKET).remove(rutas);
    },
    async subirFoto(file, max = 1400, cuadrada = false) {
      const blob = await comprimir(file, max, 0.84, cuadrada);
      const ruta = `${new Date().getFullYear()}/${crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)}.jpg`;
      ok(await cliente().storage.from(BUCKET).upload(ruta, blob, { contentType: "image/jpeg", cacheControl: "31536000" }));
      return cliente().storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
    },
    async borrarFoto(url) { const r = rutaDe(url); if (r) await cliente().storage.from(BUCKET).remove([r]); },
    async ajustes() {
      const { data } = await cliente().from("ajustes").select("*").eq("id", 1).maybeSingle();
      const a = { orden_automatico: true, whatsapp: C.WHATSAPP, instagram: C.INSTAGRAM, texto_envio: "", direccion: "", alias_pago: "", titular_pago: "", ...(data || {}) };
      if (!a.portada_movil) a.portada_movil = PORTADA_FIJA.movil;
      if (!a.portada_escritorio) a.portada_escritorio = PORTADA_FIJA.escritorio;
      return a;
    },
    async guardarAjustes(a) {
      return ok(await cliente().from("ajustes").upsert({ id: 1, whatsapp: soloDigitos(a.whatsapp), instagram: a.instagram, texto_envio: a.texto_envio,
        direccion: a.direccion, alias_pago: a.alias_pago || null, titular_pago: a.titular_pago || null, portada_movil: a.portada_movil || null, portada_escritorio: a.portada_escritorio || null,
        orden_automatico: a.orden_automatico !== false, mensaje_pedido: a.mensaje_pedido || null }).select().single());
    },
    async ingresar(usuario, clave, captchaToken) {
      const email = usuario.includes("@") ? usuario.trim() : `${usuario.trim().toLowerCase()}@${C.DOMINIO_USUARIO}`;
      const { error } = await cliente().auth.signInWithPassword({ email, password: clave, options: captchaToken ? { captchaToken } : undefined });
      if (error) {
        if (error.status === 429) throw Object.assign(new Error("Demasiados intentos desde esta conexión. Esperá unos minutos."), { bloqueo: true });
        throw new Error("Usuario o contraseña incorrectos.");
      }
      const { data: esAdmin } = await cliente().rpc("es_admin");
      if (!esAdmin) { await cliente().auth.signOut(); throw new Error("Este usuario no tiene permiso de administrador."); }
      return true;
    },
    async salir() { await cliente().auth.signOut(); },
    async correo() { const { data } = await cliente().auth.getSession(); return data.session?.user?.email || ""; },
    async cambiarCorreo(email) {
      // Supabase manda un correo de confirmación (a la dirección nueva y, por seguridad, también a la anterior).
      const { error } = await cliente().auth.updateUser({ email }, { emailRedirectTo: urlPanel() });
      if (error) throw new Error(error.message);
      return "confirmar";
    },
    async recuperarClave(email, captchaToken) {
      const { error } = await cliente().auth.resetPasswordForEmail(email.trim(), { redirectTo: urlPanel(), captchaToken });
      if (error && error.status === 429) throw new Error("Se pidieron demasiados correos. Probá de nuevo en un rato.");
      // Por seguridad no se avisa si el correo existe o no.
    },
    alRecuperar(fn) { cliente().auth.onAuthStateChange((evento) => { if (evento === "PASSWORD_RECOVERY") fn(); }); },
    async nuevaClave(c) { const { error } = await cliente().auth.updateUser({ password: c }); if (error) throw new Error(error.message); },
    async registrarPedido(items) {
      // Cualquier visitante puede sumar pedidos, pero solo a través de esta función, con límites (ver instalar.sql).
      await cliente().rpc("registrar_pedido", { items: items.map((i) => ({ id: i.id, cant: i.cant })) });
    },
    async cambiarClave(actual, nueva) {
      const { data } = await cliente().auth.getSession();
      const email = data.session?.user?.email;
      if (!email) throw new Error("Tu sesión venció. Volvé a ingresar.");
      const { error: e1 } = await cliente().auth.signInWithPassword({ email, password: actual });
      if (e1) throw new Error("La contraseña actual no es correcta.");
      const { error: e2 } = await cliente().auth.updateUser({ password: nueva });
      if (e2) throw new Error(e2.message);
    },
    async sesion() { const { data } = await cliente().auth.getSession(); return data.session ? { usuario: data.session.user.email } : null; }
  };

  window.Datos = Object.assign(MODO === "supabase" ? nube : demo, { modo: MODO, MAX_FOTOS, PORTADA });
  window.Util = { revisarClave, claveSegura, plata, precioFinal, tieneDescuento, porcentaje, ahorro, soloDigitos, el, sinPrecio, agotado, puntaje, armarMensaje, MENSAJE_PREDETERMINADO, DATOS_MENSAJE };
})();
