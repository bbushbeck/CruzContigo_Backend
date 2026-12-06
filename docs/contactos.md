# Contactos de emergencia (`/familiares/:id/contactos`)

Personas a quienes llamar en una emergencia, en orden de prioridad (RF-15).
Aparecen en la ficha de emergencia, también sin conexión. Las reglas comunes
están en [convenciones.md](convenciones.md). Todas las rutas exigen
`Authorization: Bearer <token>`.

- Hasta 10 contactos por persona.
- `prioridad` empieza en 1 y no deja huecos: al eliminar uno, los demás suben.
- El teléfono se guarda sin espacios, guiones ni paréntesis. Acepta de 10 a 15
  dígitos, con `+` opcional.

## Contrato HTTP

| Método | Ruta | Quién | Resultado |
| --- | --- | --- | --- |
| GET | `/familiares/:id/contactos` | Integrante, incluido `temporal` | 200, contactos por prioridad |
| POST | `/familiares/:id/contactos` | Editor | 201, contacto creado al final |
| PUT | `/familiares/:id/contactos/orden` | Editor | 200, lista con el nuevo orden |
| PUT | `/familiares/:id/contactos/:contactoId` | Editor | 200, contacto actualizado |
| DELETE | `/familiares/:id/contactos/:contactoId` | Editor | 204, sin cuerpo |

Editor: `titular`, `administrador` o `cocuidador`. Un `profesional` no tiene
acceso a este módulo.

Errores comunes a todas las rutas: 401 sin sesión. 403
`No tienes acceso a esta persona` si la cuenta no está en la red o la persona
no existe. 403 `Tu acceso profesional se limita a la ficha médica`. En las
rutas de edición, 403 `Tu rol no permite editar esta información` para
`solo_lectura` y `temporal`.

## Objeto contacto

```json
{
  "id": "f3e290b3-ea78-488a-bb46-58db4d57da10",
  "nombre": "Luis Hernández",
  "telefono": "8112345679",
  "parentesco": "hijo",
  "prioridad": 1
}
```

| Campo | Obligatorio | Notas |
| --- | --- | --- |
| `nombre` | Sí | De 2 a 120 caracteres. |
| `telefono` | Sí | De 10 a 15 dígitos; se limpian espacios, guiones y paréntesis. |
| `parentesco` | No | Hasta 40 caracteres. |
| `prioridad` | Solo en respuestas | Se cambia con `PUT /orden`. |

## GET `/familiares/:id/contactos`

**Quién:** cualquier integrante, incluido `temporal`.

Respuesta 200:

```json
[
  { "id": "f3e290b3-ea78-488a-bb46-58db4d57da10", "nombre": "Luis Hernández", "telefono": "8112345679", "parentesco": "hijo", "prioridad": 1 },
  { "id": "10987b00-930d-48e6-8be7-2b08c1b8111f", "nombre": "Ana López", "telefono": "8119876543", "parentesco": "vecina", "prioridad": 2 }
]
```

## POST `/familiares/:id/contactos`

Agrega un contacto con la última prioridad.

**Quién:** editor.

```json
{ "nombre": "Luis Hernández", "telefono": "81 1234 5679", "parentesco": "hijo" }
```

Respuesta 201: el objeto contacto, con `"telefono": "8112345679"` y
`"prioridad": 1`.

**Errores:**

- 400 `Datos inválidos`:

  ```json
  {
    "error": "Datos inválidos",
    "detalles": { "nombre": ["El nombre es obligatorio"], "telefono": ["El teléfono debe tener 10 dígitos"] }
  }
  ```

- 409 `Puedes registrar hasta 10 contactos`.

## PUT `/familiares/:id/contactos/orden`

Cambia la prioridad. `ids` debe traer **todos** los contactos de la persona,
cada uno una vez, en el orden nuevo.

**Quién:** editor.

```json
{ "ids": ["10987b00-930d-48e6-8be7-2b08c1b8111f", "f3e290b3-ea78-488a-bb46-58db4d57da10"] }
```

Respuesta 200: la lista completa con las prioridades nuevas.

**Errores:** 400 si `ids` está vacío, tiene más de 10, trae algo que no es
UUID o repite uno (`Hay contactos repetidos`). 409
`La lista de contactos cambió. Vuelve a cargarla.` si faltan o sobran contactos.

## PUT `/familiares/:id/contactos/:contactoId`

Reemplaza nombre, teléfono y parentesco. La prioridad no cambia.

**Quién:** editor.

```json
{ "nombre": "Luis Hernández", "telefono": "8112345679", "parentesco": "hijo mayor" }
```

Respuesta 200: el contacto actualizado.

**Errores:** 400 `Datos inválidos`. 404 `Ese contacto no existe`, también si
pertenece a otra persona.

## DELETE `/familiares/:id/contactos/:contactoId`

Elimina el contacto y recorre las prioridades de los demás.

**Quién:** editor.

Respuesta 204, sin cuerpo.

**Errores:** 404 `Ese contacto no existe`.
