# Red de cuidado e invitaciones

Quién cuida a cada persona y cómo se suma alguien nuevo (HU-17, HU-26). El
gestor invita y la persona invitada acepta desde su cuenta. Las reglas comunes
están en [convenciones.md](convenciones.md). Todas las rutas exigen
`Authorization: Bearer <token>`.

- Roles que se pueden invitar: `administrador`, `cocuidador`, `solo_lectura`,
  `temporal`. El acceso `profesional` se otorga en
  [accesos.md](accesos.md), no por invitación.
- Con `telefono`, solo ese número puede usar la invitación. Sin `telefono`,
  la usa quien tenga el código o el enlace.
- El código es de un solo uso y vence en 7 días. En la base solo se guarda su
  hash, así que la API lo entrega una sola vez, al crear la invitación.
- Una persona admite hasta 20 invitaciones pendientes.
- `temporal` exige `accesoHasta` (como máximo 365 días). Sin
  `permisoFicha: true` no ve la ficha médica.
- Al aceptar, se crea el acceso en `miembro_red` y se guarda el consentimiento
  con la versión del aviso que aceptó quien invitó.

## Contrato HTTP

| Método | Ruta | Quién | Resultado |
| --- | --- | --- | --- |
| GET | `/familiares/:id/red` | Integrante, salvo `temporal` | 200, integrantes e invitaciones pendientes |
| POST | `/familiares/:id/invitaciones` | Gestor | 201, invitación con su código |
| DELETE | `/familiares/:id/invitaciones/:invitacionId` | Gestor | 204, invitación cancelada |
| GET | `/invitaciones` | Cualquier cuenta | 200, invitaciones para su teléfono |
| POST | `/invitaciones/consultar` | Cualquier cuenta | 200, vista previa por código |
| POST | `/invitaciones/aceptar` | Cualquier cuenta | 200, acceso creado |
| DELETE | `/invitaciones/:invitacionId` | Destinatario | 204, invitación rechazada |

## GET `/familiares/:id/red`

Integrantes activos de la red. `puedeInvitar` dice si la cuenta es gestora.
Solo el gestor ve las invitaciones pendientes y los accesos `profesional`.

**Quién:** cualquier integrante salvo `temporal` y `profesional`.

Respuesta 200, para el gestor:

```json
{
  "puedeInvitar": true,
  "miembros": [
    {
      "id": "97268a16-bee3-4902-b547-9c2b1b507220",
      "nombre": null,
      "telefono": "•••• 0002",
      "rol": "cocuidador",
      "relacion": "hija",
      "estado": "activo",
      "venceEn": null,
      "permisoFicha": false,
      "esTuCuenta": false
    },
    {
      "id": "ea2b7e0a-801c-4139-807c-91e6be6d2936",
      "nombre": null,
      "telefono": "•••• 0001",
      "rol": "administrador",
      "relacion": "madre",
      "estado": "activo",
      "venceEn": null,
      "permisoFicha": false,
      "esTuCuenta": true
    }
  ],
  "invitaciones": [
    {
      "id": "d9885955-6b14-4e0c-a673-d5a1f9ad0248",
      "telefono": null,
      "rol": "temporal",
      "relacion": null,
      "accesoHasta": "2027-01-15T23:59:00Z",
      "permisoFicha": false,
      "expiraEn": "2026-12-13T19:15:45Z"
    }
  ]
}
```

A un `cocuidador` le llega `"puedeInvitar": false` e `"invitaciones": []`.

**Errores:** 401 sin sesión. 403 `No tienes acceso a esta persona` si la cuenta
no está en la red o la persona no existe. 403
`Tu acceso temporal no incluye la red de cuidado`. 403
`Tu acceso profesional se limita a la ficha médica`.

## POST `/familiares/:id/invitaciones`

Crea una invitación y devuelve el código (formato `XXXXX-XXXXX`, sin `0`, `O`,
`1`, `I` ni `L`) y el enlace que abre la app.

**Quién:** gestor.

```json
{
  "telefono": "8110000002",
  "rol": "cocuidador",
  "relacion": "hija",
  "versionAviso": "2026-11",
  "aceptaAviso": true
}
```

| Campo | Obligatorio | Notas |
| --- | --- | --- |
| `telefono` | No | 10 dígitos o número con `+`. |
| `rol` | Sí | `administrador`, `cocuidador`, `solo_lectura`, `temporal`. |
| `relacion` | No | Hasta 40 caracteres. |
| `accesoHasta` | Solo para `temporal` | Fecha futura, como máximo 365 días. |
| `permisoFicha` | No | `false` por defecto. Solo aplica a `temporal`. |
| `versionAviso` | Sí | Debe ser la versión vigente del aviso: `2026-11`. |
| `aceptaAviso` | Sí | Debe ser `true`. |

Respuesta 201:

```json
{
  "invitacion": {
    "id": "aa63165f-9d44-49f3-b832-5f15a50cb6ef",
    "telefono": "•••• 0002",
    "rol": "cocuidador",
    "relacion": "hija",
    "accesoHasta": null,
    "permisoFicha": false,
    "expiraEn": "2026-12-13T19:15:45Z"
  },
  "codigo": "9GEZM-GFG5N",
  "enlace": "cruzcontigo://invitacion/9GEZMGFG5N"
}
```

**Errores:**

- 400 `Datos inválidos`. Por ejemplo, un `temporal` sin fecha:

  ```json
  { "error": "Datos inválidos", "detalles": { "accesoHasta": ["Indica hasta cuándo dura el acceso temporal"] } }
  ```

  Otros mensajes: `El aviso de privacidad cambió; revísalo de nuevo`,
  `Debes aceptar el aviso de privacidad`, `La fecha de vencimiento debe ser futura`.
- 400 `No puedes invitarte a ti mismo`. 400 `Número telefónico inválido`.
- 401 sin sesión.
- 403 `Solo la persona titular o su responsable puede autorizar o revocar accesos`.
- 409 `Esa persona ya forma parte de la red`.
- 409 `Hay demasiadas invitaciones pendientes. Cancela alguna primero.`

## DELETE `/familiares/:id/invitaciones/:invitacionId`

Cancela una invitación pendiente. El código deja de servir.

**Quién:** gestor.

Respuesta 204, sin cuerpo.

**Errores:** 401. 403 si no es gestor. 404
`Esa invitación no existe o ya no está pendiente`.

## GET `/invitaciones`

Invitaciones vigentes dirigidas al teléfono de la sesión, salvo las que creó
la propia cuenta.

**Quién:** cualquier cuenta con sesión.

Respuesta 200:

```json
[
  {
    "id": "aa63165f-9d44-49f3-b832-5f15a50cb6ef",
    "familiarNombre": "Rosa María Hernández López",
    "rol": "cocuidador",
    "relacion": "hija",
    "accesoHasta": null,
    "permisoFicha": false,
    "expiraEn": "2026-12-13T19:15:45Z",
    "invitadaPor": "•••• 0001"
  }
]
```

`invitadaPor` es el nombre de quien invitó o, si no tiene, su teléfono
enmascarado.

**Errores:** 401.

## POST `/invitaciones/consultar`

Muestra una invitación antes de aceptarla. El código va en el cuerpo, no en la
URL, para que no quede en registros de acceso. Los guiones y las minúsculas
se ignoran.

**Quién:** cualquier cuenta con sesión. Si la invitación tiene teléfono, solo
ese número.

```json
{ "codigo": "U7CCM-EBNHH" }
```

Respuesta 200: un objeto como los de `GET /invitaciones`.

**Errores:** 400 si el código tiene menos de 8 caracteres
(`El código está incompleto`). 400 `No puedes aceptar tu propia invitación`.
401. 403 `Esta invitación es para otro número de teléfono`. 404
`No encontramos esa invitación. Revisa el código.`. 410
`La invitación venció o ya se usó. Pide una nueva.`.

## POST `/invitaciones/aceptar`

Acepta la invitación y crea el acceso. Recibe el `codigo` (invitaciones por
enlace) o el `invitacionId` (invitaciones a su teléfono), nunca los dos.

**Quién:** el destinatario de la invitación.

```json
{ "invitacionId": "aa63165f-9d44-49f3-b832-5f15a50cb6ef" }
```

Respuesta 200:

```json
{
  "familiarID": "33d1a8ed-fa27-4afd-96d5-7f6c813e44f9",
  "nombre": "Rosa María Hernández López",
  "rol": "cocuidador"
}
```

**Errores:** los mismos que `consultar`, y además:

- 400 `Envía el código o la invitación, no ambos`.
- 404 si se envía el `invitacionId` de una invitación por enlace.
- 409 `Ya administras este perfil`.
- 410 si quien invitó ya no es gestor, si el `accesoHasta` ya pasó, o si la
  invitación ya se usó.

## DELETE `/invitaciones/:invitacionId`

Rechaza una invitación dirigida al teléfono de la sesión.

**Quién:** el destinatario.

Respuesta 204, sin cuerpo.

**Errores:** 401. 404 `Esa invitación no existe o ya no está pendiente`. Ese
mismo 404 se responde si la invitación es para otro teléfono.
