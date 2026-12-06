# Recordatorios — DOC-09
Se requiere `Authorization: Bearer <token>` de sesión válido. Usar `Accept: application/json` y, para POST/PUT, `Content-Type: application/json`. Los identificadores de ruta son UUID. GET y DELETE no requieren cuerpo.

familiarID UUID, titulo de 1–120 caracteres, fecha ISO 8601 con zona (año UTC 1000–9999), completado booleano opcional (false por defecto). Las respuestas usan UTC sin milisegundos. Solo avisos de una ocurrencia; las notificaciones locales se programan en iOS.

## GET `/recordatorios`

Lista avisos accesibles ordenados por fecha e ID; sin resultados devuelve []

**Permisos:** Titular de la persona o miembro activo vigente no profesional; además, propietario de avisos personales.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`.

**Cuerpo de solicitud:**

Sin cuerpo.

**Respuesta 200:**

```json
[
  {
    "id": "22222222-2222-4222-8222-222222222222",
    "familiarID": "11111111-1111-4111-8111-111111111111",
    "titulo": "Revisar agenda",
    "fecha": "2026-12-07T15:00:00Z",
    "completado": false
  }
]
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | No emitido por el control de acceso de este módulo; se filtra o devuelve 404 |
| 404 | No se emite por ausencia de avisos |

## POST `/recordatorios`

Crea un aviso compartido o privado para familiar antiguo sin titular, creador ni miembros

**Permisos:** Titular de la persona o miembro vigente titular, administrador o cocuidador; propietario de avisos personales; cualquier cuenta autenticada para el caso antiguo sin vínculo.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "titulo": "Revisar agenda",
  "fecha": "2026-12-07T15:00:00Z",
  "completado": false
}
```

**Respuesta 201:**

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "titulo": "Revisar agenda",
  "fecha": "2026-12-07T15:00:00Z",
  "completado": false
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | No emitido por el control de acceso de este módulo; se filtra o devuelve 404 |
| 404 | Familiar inexistente o no disponible para escritura |

## PUT `/recordatorios/:id`

Reemplaza el aviso; completado true desactiva el aviso. Si se cambia de familiar se valida el destino; un aviso personal conserva su privacidad

**Permisos:** Titular de la persona o miembro vigente titular, administrador o cocuidador; propietario de avisos personales.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "titulo": "Revisar agenda",
  "fecha": "2026-12-07T15:00:00Z",
  "completado": true
}
```

**Respuesta 200:**

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "titulo": "Revisar agenda",
  "fecha": "2026-12-07T15:00:00Z",
  "completado": true
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | No emitido por el control de acceso de este módulo; se filtra o devuelve 404 |
| 404 | Recordatorio no disponible para editar o familiar no disponible |

## DELETE `/recordatorios/:id`

Elimina un aviso accesible para escritura

**Permisos:** Titular de la persona o miembro vigente titular, administrador o cocuidador; propietario de avisos personales.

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
| 403 | No emitido por el control de acceso de este módulo; se filtra o devuelve 404 |
| 404 | Recordatorio no disponible para eliminar |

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

Los avisos personales permanecen privados aunque se vincule posteriormente al familiar. Los profesionales no acceden a avisos compartidos. No hay endpoint individual GET ni recurrencia automática en este contrato. Para GET, 400 solo corresponde a errores generales de parsing, no a validación de parámetros.
