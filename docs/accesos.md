# Accesos a la ficha (`/familiares/:id/accesos`)

La persona titular decide quién consulta sus datos. Si no tiene cuenta propia,
lo decide su responsable: los administradores de su red (HU-08, HU-16). Este
módulo otorga y revoca accesos directos, guarda los consentimientos, muestra
la bitácora y controla el QR de la ficha de emergencia. Las reglas comunes
están en [convenciones.md](convenciones.md). Todas las rutas exigen
`Authorization: Bearer <token>`.

- A diferencia de una [invitación](red.md), el acceso directo se aplica al
  momento y exige que el teléfono ya tenga cuenta.
- Cada autorización o revocación se guarda en `consentimiento` con la versión
  del aviso, la fecha, quién la otorga, a quién y la sesión (RF-31).
- Un `profesional` solo se autoriza si su cuenta está en `profesional_convenio`
  con un convenio activo y vigente. Su acceso dura 7 días por defecto y 30
  como máximo. Si el convenio vence, pierde el acceso.
- `consentimiento` y `bitacora_acceso` son de solo inserción.

## Contrato HTTP

| Método | Ruta | Quién | Resultado |
| --- | --- | --- | --- |
| GET | `/familiares/:id/accesos` | Gestor | 200, versión del aviso y accesos |
| POST | `/familiares/:id/accesos` | Gestor | 201, acceso otorgado |
| DELETE | `/familiares/:id/accesos/:miembroId` | Gestor | 204, acceso revocado |
| GET | `/familiares/:id/accesos/consentimientos` | Gestor | 200, últimos 100 consentimientos |
| GET | `/familiares/:id/accesos/bitacora` | Gestor | 200, últimas 100 entradas de la bitácora |
| GET | `/familiares/:id/accesos/qr` | Integrante | 200, si el QR está permitido |
| PUT | `/familiares/:id/accesos/qr` | Gestor | 200, nuevo estado del QR |

Si quien llama no es gestor, las rutas de gestor responden 403
`Solo la persona titular o su responsable puede autorizar o revocar accesos`.
Esto incluye al `administrador` cuando la persona tiene titular. Lo mismo
ocurre si la persona no existe.

## GET `/familiares/:id/accesos`

Accesos activos e invitados de la persona, y la versión vigente del aviso de
privacidad que la app debe mostrar antes de autorizar.

**Quién:** gestor.

Respuesta 200:

```json
{
  "versionAviso": "2026-11",
  "miembros": [
    {
      "id": "8da50bf9-12b1-4fb9-a719-13da1b1fc19e",
      "nombre": null,
      "telefono": "•••• 0003",
      "rol": "solo_lectura",
      "relacion": "hermano",
      "estado": "activo",
      "venceEn": null,
      "permisoFicha": false,
      "esTuCuenta": false
    }
  ]
}
```

`estado` vale `vencido` cuando un acceso activo ya pasó su `venceEn`.

**Errores:** 401. 403 si no es gestor.

## POST `/familiares/:id/accesos`

Otorga un acceso a una cuenta registrada, buscada por su teléfono. Si la cuenta
ya tenía un acceso a la persona, se reemplaza.

**Quién:** gestor.

```json
{
  "telefono": "8110000003",
  "rol": "solo_lectura",
  "relacion": "hermano",
  "versionAviso": "2026-11",
  "aceptaAviso": true
}
```

| Campo | Obligatorio | Notas |
| --- | --- | --- |
| `telefono` | Sí | 10 dígitos o número con `+`. |
| `rol` | Sí | `cocuidador`, `solo_lectura`, `profesional`. |
| `relacion` | No | Hasta 40 caracteres. |
| `diasVigencia` | No | De 1 a 365. Para `profesional`: 7 por defecto y 30 como máximo. Los demás roles no vencen si se omite. |
| `versionAviso` | Sí | Versión vigente: `2026-11`. |
| `aceptaAviso` | Sí | Debe ser `true`. |

Respuesta 201: el acceso creado, con la misma forma que en la lista.

**Errores:**

- 400 `Datos inválidos`. Por ejemplo, con un aviso desactualizado:

  ```json
  { "error": "Datos inválidos", "detalles": { "versionAviso": ["El aviso de privacidad cambió; revísalo de nuevo"] } }
  ```

- 400 `No puedes cambiar tu propio acceso`. 400 `Número telefónico inválido`.
- 401. 403 si no es gestor.
- 403 `Ese número no pertenece a un profesional con convenio vigente`.
- 404 `Ese número aún no tiene cuenta en CruzContigo. Pídele que se registre primero.`
- 409 `Esa persona ya administra este perfil`.

## DELETE `/familiares/:id/accesos/:miembroId`

Revoca un acceso. `:miembroId` es el `id` que devuelve la lista. Revocar un
acceso ya revocado responde 204 sin cambios.

**Quién:** gestor.

Respuesta 204, sin cuerpo.

**Errores:** 400 `No puedes revocar tu propio acceso`. 401. 403 si no es
gestor. 404 `Ese acceso no existe`. 409 `No se puede revocar a la persona titular`.

## GET `/familiares/:id/accesos/consentimientos`

Historial de autorizaciones, revocaciones y cambios del QR, del más reciente al
más antiguo. `accion` puede ser `autorizar`, `revocar`, `compartir_qr` o
`retirar_qr`.

**Quién:** gestor.

Respuesta 200:

```json
[
  {
    "id": "5515f5e4-2ac5-4502-8fe2-3419e56bfc17",
    "accion": "autorizar",
    "rol": "solo_lectura",
    "versionAviso": "2026-11",
    "fecha": "2026-12-06T19:15:45Z",
    "otorgadoPor": { "nombre": null, "telefono": "•••• 0001" },
    "usuario": { "nombre": null, "telefono": "•••• 0003" }
  }
]
```

**Errores:** 401. 403 si no es gestor.

## GET `/familiares/:id/accesos/bitacora`

Quién consultó o editó la ficha médica, cuándo y desde qué dispositivo
(RF-32). `accion` puede ser `consultar_ficha` o `editar_ficha`. Las consultas
repetidas de una misma sesión en 15 minutos cuentan como una.

**Quién:** gestor.

Respuesta 200:

```json
[
  {
    "id": "ad92b194-c5e8-4f20-bd09-90890f1fc73e",
    "accion": "consultar_ficha",
    "rol": "cocuidador",
    "fecha": "2026-12-06T19:18:00Z",
    "usuario": { "nombre": null, "telefono": "•••• 0002" },
    "dispositivo": "iPhone de Ana",
    "esTuCuenta": false
  }
]
```

**Errores:** 401. 403 si no es gestor.

## GET `/familiares/:id/accesos/qr`

Indica si el QR de la ficha de emergencia está permitido (HU-19). La app lo
consulta para mostrar el código sin conexión.

**Quién:** cualquier integrante, incluido `temporal`. Un `profesional` recibe 403.

Respuesta 200:

```json
{ "consentido": false, "fecha": null, "versionAviso": "2026-11" }
```

**Errores:** 401. 403 `No tienes acceso a esta persona`.

## PUT `/familiares/:id/accesos/qr`

Permite o retira el QR. Cada cambio queda en `consentimiento` como
`compartir_qr` o `retirar_qr`. Enviar el estado que ya tiene no crea un
registro nuevo.

**Quién:** gestor.

Para permitirlo:

```json
{ "consentido": true, "versionAviso": "2026-11", "aceptaAviso": true }
```

Para retirarlo: `{ "consentido": false }`.

Respuesta 200:

```json
{ "consentido": true, "fecha": "2026-12-06T19:15:45Z", "versionAviso": "2026-11" }
```

**Errores:** 400 si falta `consentido`, o si `consentido` es `true` sin
`aceptaAviso: true` o con otra versión del aviso. 401. 403 si no es gestor.
