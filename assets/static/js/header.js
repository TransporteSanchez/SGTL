function apiDelEncabezado() {
  return window.SGTL ? SGTL.api : 'http://localhost:50222/api';
}

function loadHeader() {
  return fetch('views/header.html').then(respuesta => {
    if (!respuesta.ok) throw new Error('No se pudo cargar el encabezado.');
    return respuesta.text();
  }).then(html => {
    document.getElementById('header-container').innerHTML = html;
    setupUserInfo();
  });
}

function cerrarSesion() {
  const token = localStorage.getItem('token');
  ['token', 'username', 'nombre', 'apellido', 'userRole'].forEach(clave => localStorage.removeItem(clave));
  fetch(apiDelEncabezado() + '/logout', {
    method: 'POST',
    keepalive: true,
    headers: { Authorization: 'Bearer ' + token }
  }).catch(() => {});
  window.location.replace('Login.html');
}

function setupUserInfo() {
  const token = localStorage.getItem('token');

  if (!token) {
    document.getElementById('loading-redirect').style.display = 'flex';
    window.location.replace('Login.html');
    return;
  }

  mostrarUsuario();
  colorDelMenu().then(color => {
    if (color) document.getElementById('userInitials').style.backgroundColor = color;
  }, () => {});

  // header.html se carga dentro de #app y las ventanas van fuera.
  const ventana = document.getElementById('modalClave');
  if (ventana.parentElement !== document.body) document.body.appendChild(ventana);

  const distinta = 'Tiene que ser distinta de la actual.';
  const regla = 'Tiene que tener de 8 a 20 caracteres, con al menos una letra y un número.';
  const validador = SGTL.validador([
    { id: 'claveActual', requerido: 'Completá la contraseña actual.' },
    {
      id: 'claveNueva',
      requerido: 'Completá la contraseña nueva.',
      validar: (valor, campo) => {
        const clave = campo.value;
        if (clave.length < 8 || clave.length > 20 || !/[A-Za-z]/.test(clave) || !/[0-9]/.test(clave)) return regla;
        if (clave === document.getElementById('claveActual').value) return distinta;
        return '';
      }
    },
    {
      id: 'claveRepetir',
      requerido: 'Repetí la contraseña nueva.',
      validar: (valor, campo) => campo.value === document.getElementById('claveNueva').value
        ? ''
        : 'No coincide con la contraseña nueva.'
    }
  ]);

  document.getElementById('cambiarClaveBtn').addEventListener('click', evento => {
    evento.preventDefault();
    SGTL.reiniciarFormulario('#formClave', '#avisoClave');
    validador.reiniciar();
    SGTL.modal(ventana, 'show');
  });

  document.getElementById('formClave').addEventListener('submit', evento => {
    evento.preventDefault();
    validador.validarTodo();
    if (!SGTL.revisarFormulario('#formClave', '#avisoClave')) return;

    const listo = SGTL.procesando('#guardarClave');
    fetch(SGTL.api + '/Usuarios/CambiarContrasena', {
      method: 'POST',
      headers: SGTL.encabezados({ 'Content-Type': 'application/json' }),
      cache: 'no-store',
      body: JSON.stringify({
        ContrasenaActual: document.getElementById('claveActual').value,
        ContrasenaNueva: document.getElementById('claveNueva').value
      })
    }).catch(() => {
      throw new Error('No se pudo conectar con el servidor. Revisá la conexión y probá de nuevo.');
    }).then(respuesta => respuesta.json().catch(() => null).then(datos => {
      if (!respuesta.ok) throw new Error(SGTL.mensajeError(
        { status: respuesta.status, responseJSON: datos },
        'No se pudo cambiar la contraseña. Probá de nuevo.'
      ));
      return datos;
    })).then(datos => {
      listo();
      SGTL.modal(ventana, 'hide');
      SGTL.toastExito(datos && datos.message ? datos.message : 'Contraseña actualizada. Volvé a iniciar sesión.');
      // La sesión deja de valer: hay que volver a entrar con la nueva.
      setTimeout(cerrarSesion, 2500);
    }).catch(error => {
      listo();
      SGTL.avisoFormulario('#avisoClave', error.message);
    });
  });

  document.getElementById('logoutBtn').addEventListener('click', evento => {
    evento.preventDefault();
    cerrarSesion();
  });
}

function mostrarUsuario() {
  const nombre = localStorage.getItem('nombre');
  const apellido = localStorage.getItem('apellido');
  if (!nombre || !apellido) return;

  const iniciales = document.getElementById('userInitials');
  document.getElementById('usernameDisplay').textContent = nombre + ' ' + apellido;
  iniciales.textContent = (nombre[0] + apellido[0]).toUpperCase();
  Object.assign(iniciales.style, {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '40px',
    height: '40px',
    backgroundColor: window.SGTL_CONTENIDO_DEFAULT.menu,
    color: '#fff',
    borderRadius: '50%',
    fontWeight: 'bold',
    fontSize: '1rem'
  });
}

function colorDelMenu() {
  return fetch(apiDelEncabezado() + '/GestionContenido/1').then(respuesta => {
    if (!respuesta.ok) throw new Error('No se pudo cargar la apariencia.');
    return respuesta.json();
  }).then(contenido => contenido.ColorBotonesMenu);
}
