# Diario de cuidado — DOC-09

Base de desarrollo: `http://localhost:3000`. Los UUID y datos de los ejemplos son ficticios; las respuestas son ilustrativas, no resultados de ejecución.

## Contrato común

Se requiere `Authorization: Bearer <token>` de sesión válido. Usar `Accept: application/json` y, para POST/PUT, `Content-Type: application/json`. Los identificadores de ruta son UUID. GET y DELETE no requieren cuerpo.

Categorias obligatorias: alimentación, sueño, ánimo, incidencia, otro. 
Texto obligatorio de 1–2000 caracteres tras recortar espacios. 
Fecha opcional; convertible a fecha válida; máximo cinco minutos en el futuro. Usar ISO 8601. 
POST sin fecha usa la actual; PUT sin fecha conserva la anterior. Los campos desconocidos se descartan.

## GET `/familiares/:id/diario`

Lista hasta 50 notas, ordenadas por fecha y creación descendentes. Filtros opcionales `?categoria=animo&antes=2026-12-02T00:00:00Z`; antes es exclusivo. Devuelve [] si no hay notas

**Permisos:** Miembro vigente titular, administrador, cocuidador, solo_lectura o temporal; profesional excluido.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`.

**Cuerpo de solicitud:**

Sin cuerpo.

**Respuesta 200:**

```json
[
  {
    "id": "22222222-2222-4222-8222-222222222222",
    "familiarID": "11111111-1111-4111-8111-111111111111",
    "categoria": "animo",
    "texto": "Se encuentra de buen ánimo.",
    "fecha": "2026-12-01T12:00:00Z",
    "creadoEn": "2026-12-01T12:05:00Z",
    "editadoEn": null,
    "autor": {
      "nombre": "Cuidador de ejemplo",
      "esTuyo": true
    }
  }
]
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | Acceso o rol insuficiente |
| 404 | No se emite por ausencia de notas; falta de membresía devuelve 403 |

## POST `/familiares/:id/diario`

Crea nota con autor obtenido de la sesión

**Permisos:** Miembro vigente titular, administrador, cocuidador o temporal.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "categoria": "animo",
  "texto": "Se encuentra de buen ánimo.",
  "fecha": "2026-12-01T12:00:00Z"
}
```

**Respuesta 201:**

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "categoria": "animo",
  "texto": "Se encuentra de buen ánimo.",
  "fecha": "2026-12-01T12:00:00Z",
  "creadoEn": "2026-12-01T12:05:00Z",
  "editadoEn": null,
  "autor": {
    "nombre": "Cuidador de ejemplo",
    "esTuyo": true
  }
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | Acceso o rol insuficiente |
| 404 | No hay 404 explícito en creación; falta de membresía devuelve 403 |

## PUT `/familiares/:id/diario/:notaId`

Actualiza nota y registra editadoEn

**Permisos:** Miembro vigente titular, administrador, cocuidador o temporal y autor de la nota.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "categoria": "animo",
  "texto": "Nota actualizada.",
  "fecha": "2026-12-01T12:00:00Z"
}
```

**Respuesta 200:**

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "categoria": "animo",
  "texto": "Nota actualizada.",
  "fecha": "2026-12-01T12:00:00Z",
  "creadoEn": "2026-12-01T12:05:00Z",
  "editadoEn": "2026-12-01T13:00:00Z",
  "autor": {
    "nombre": "Cuidador de ejemplo",
    "esTuyo": true
  }
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | Acceso o rol insuficiente |
| 404 | Nota inexistente para el familiar |

## DELETE `/familiares/:id/diario/:notaId`

Elimina una nota propia

**Permisos:** Miembro vigente titular, administrador, cocuidador o temporal y autor de la nota.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`.

**Cuerpo de solicitud:**

Sin cuerpo.

**Respuesta 204:**

Sin cuerpo.

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | Acceso o rol insuficiente |
| 404 | Nota inexistente para el familiar |

## Formato de errores

Validación (400):

```json
{
  "error": "Datos inválidos",
  "detalles": {
    "general": [
      "Ejemplo de mensaje de validación"
    ]
  }
}
```

JSON mal formado: `{"error":"JSON mal formado"}` (400). Los errores de negocio usan `{"error":"mensaje"}`; los errores inesperados devuelven 500 con `{"error":"Error interno del servidor"}`. Una sesión ausente, inválida, revocada o expirada devuelve 401. 

El nombre del autor puede ser el nombre registrado, teléfono enmascarado o “Integrante de la red”. `esTuyo` depende de la sesión consultante. El rol administrador no permite modificar notas ajenas.
