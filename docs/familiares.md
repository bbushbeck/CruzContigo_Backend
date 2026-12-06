# Personas a cargo (`/familiares`)

Registro y consulta de las personas cuidadas. Quien registra a una persona con
sesión iniciada queda como su `administrador`. Las reglas comunes están en
[convenciones.md](convenciones.md).

Todas las rutas requieren `Authorization: Bearer`. El encabezado heredado
`X-Usuario-Id` ya no se acepta: sin token, la respuesta es 401.

En la base, `nombre` guarda el nombre completo y `apellidos` va en su propia
columna, así que «Rosa María» + «Hernández López» vuelve igual que se envió.
Una persona registrada antes de esa columna no tiene `apellidos` guardados: la
respuesta separa su nombre completo en la primera palabra y el resto. `notas`
se guarda y vuelve en la respuesta, salvo para un acceso `profesional`.

## Contrato HTTP

| Método | Ruta | Autenticación | Resultado |
| --- | --- | --- | --- |
| GET | `/familiares` | Bearer | 200, personas de la cuenta |
| GET | `/familiares/:id` | Bearer | 200, una persona |
| POST | `/familiares` | Bearer | 201, persona creada |
| PUT | `/familiares/:id` | Bearer | 200, persona actualizada |
| DELETE | `/familiares/:id` | Bearer | 204, sin cuerpo |

## Objeto persona

| Campo | Tipo | Notas |
| --- | --- | --- |
| `id` | UUID | Opcional al crear; si se envía, se usa. |
| `nombre` | texto | Obligatorio, de 2 a 60 caracteres. |
| `apellidos` | texto | Obligatorio, de 1 a 59. |
| `fechaNacimiento` | fecha ISO | Obligatoria, no futura, hasta 120 años atrás. Se responde a las 12:00 UTC. |
| `parentesco` | enum | `madre`, `padre`, `abuela`, `abuelo`, `hijo`, `hija`, `pareja`, `hermano`, `hermana`, `otro`. Es la relación de la cuenta que consulta. |
| `tipoCuidado` | enum | `adultoMayor`, `discapacidad`, `enfermedadCronica`, `recuperacion`, `menorNecesidades`, `otro`. |
| `telefono` | texto o null | 10 dígitos. Vuelve `null` para un acceso `profesional`. |
| `notas` | texto o null | Hasta 500. Vuelve `null` para un acceso `profesional`. |
| `fechaRegistro` | fecha ISO | Solo en respuestas. |
| `rol` | enum o null | Solo en respuestas: rol de la cuenta que consulta. |
| `accesoVenceEn` | fecha ISO o null | Solo en respuestas: vencimiento del acceso de la cuenta. |
| `permisoFicha` | booleano o null | Solo en respuestas: si un acceso `temporal` ve la ficha médica. |

## GET `/familiares`

Lista las personas en las que la cuenta tiene un acceso activo o invitado que
no ha vencido, en orden de registro.

**Quién:** cualquier cuenta con sesión. Ve solo sus personas.

**Encabezados:** `Authorization: Bearer <token>`.

Respuesta 200:

```json
[
  {
    "id": "33d1a8ed-fa27-4afd-96d5-7f6c813e44f9",
    "nombre": "Rosa María",
    "apellidos": "Hernández López",
    "fechaNacimiento": "1953-04-12T12:00:00Z",
    "parentesco": "madre",
    "tipoCuidado": "adultoMayor",
    "telefono": "8112345678",
    "notas": "Usa bastón",
    "fechaRegistro": "2026-12-06T19:15:44Z",
    "rol": "administrador",
    "accesoVenceEn": null,
    "permisoFicha": null
  }
]
```

**Errores:** 401 sin token, o con un token inválido, revocado o vencido.

## GET `/familiares/:id`

Devuelve una persona, con el `rol` y el `parentesco` de la cuenta que consulta.

**Quién:** cualquier rol vigente de la red, incluido `profesional`, que recibe
`telefono` y `notas` en `null`.

**Encabezados:** `Authorization: Bearer <token>`.

Respuesta 200: el mismo objeto que en la lista.

**Errores:** 400 si `:id` no es UUID. 401 sin sesión. 403
`No tienes acceso a esta persona` si la cuenta no está en la red o la persona
no existe. 403 `Tu acceso requiere un convenio institucional vigente` para un
`profesional` cuyo convenio venció.

## POST `/familiares`

Registra una persona. La cuenta queda como `administrador` con el
`parentesco` indicado.

**Quién:** cualquier cuenta con sesión.

**Encabezados:** `Authorization: Bearer <token>`, `Content-Type: application/json`.

```json
{
  "nombre": "Rosa María",
  "apellidos": "Hernández López",
  "fechaNacimiento": "1953-04-12T12:00:00Z",
  "parentesco": "madre",
  "tipoCuidado": "adultoMayor",
  "telefono": "8112345678",
  "notas": "Usa bastón"
}
```

Respuesta 201: el objeto persona, con `"rol": "administrador"`.

**Errores:**

- 400 `Datos inválidos`, con un mensaje por campo:

  ```json
  {
    "error": "Datos inválidos",
    "detalles": {
      "nombre": ["El nombre debe tener al menos 2 letras"],
      "fechaNacimiento": ["La fecha no puede ser futura"],
      "parentesco": ["El parentesco debe ser uno de: madre, padre, abuela, abuelo, hijo, hija, pareja, hermano, hermana, otro"]
    }
  }
  ```

- 401 sin sesión.
- 413 `El contenido enviado es demasiado grande` si el cuerpo pasa de 100 KB.
- 409 `Ya existe una persona con ese identificador` si el `id` enviado ya existe.

## PUT `/familiares/:id`

Reemplaza los datos de la persona y el `parentesco` de la cuenta que edita.
Recibe el mismo cuerpo que POST.

**Quién:** editores: `titular`, `administrador` o `cocuidador`.

**Encabezados:** `Authorization: Bearer <token>`, `Content-Type: application/json`.

Respuesta 200: el objeto persona actualizado.

**Errores:** 400 `Datos inválidos`. 401 sin sesión. 403
`No tienes acceso a esta persona` si la cuenta no está en la red o la persona
no existe. 403 `Tu rol no permite editar esta información` para
`solo_lectura` o `temporal`.

## DELETE `/familiares/:id`

Elimina a la persona y los registros que la base borra en cascada.

**Quién:** el gestor: la persona `titular` o, si no tiene, sus `administrador`.

**Encabezados:** `Authorization: Bearer <token>`.

Respuesta 204, sin cuerpo.

**Errores:** 400 si `:id` no es UUID. 401 sin sesión. 403
`No tienes acceso a esta persona` si la cuenta no está en la red o la persona
no existe. 403
`Solo la persona titular o su responsable puede autorizar o revocar accesos`
para cualquier otro rol. 409
`La persona tiene registros asociados y no se puede eliminar`.
