# Ficha médica — DOC-09

Se requiere `Authorization: Bearer <token>` de sesión válido. Usar `Accept: application/json` y, para POST/PUT, `Content-Type: application/json`. Los identificadores de ruta son UUID. GET y DELETE no requieren cuerpo.

`tipoSanguineo` obligatorio: A+, A-, B+, B-, AB+, AB-, O+, O-, desconocido. 
Alergias y enfermedades: máximo 50 por lista, sin nombres repetidos (ignorando mayúsculas); nombre 1–120 caracteres, UUID opcional; severidad leve/moderada/grave. Notas de enfermedad y observaciones hasta 1000 caracteres; médico e institución hasta 120; antecedentes hasta 4000. Campos de texto opcionales admiten null. Las listas omitidas se reemplazan por listas vacías.

## GET `/familiares/:id/ficha-medica`

Consulta y registra el acceso en bitácora

**Permisos:** Miembro vigente titular, administrador, cocuidador, solo_lectura; temporal con permisoFicha; profesional con convenio vigente.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`.

**Cuerpo de solicitud:**

Sin cuerpo.

**Respuesta 200:**

```json
{
  "tipoSanguineo": "O+",
  "alergias": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "nombre": "Penicilina",
      "severidad": "grave"
    }
  ],
  "enfermedades": [
    {
      "id": "33333333-3333-4333-8333-333333333333",
      "nombre": "Hipertensión",
      "notas": null
    }
  ],
  "medicoTratante": null,
  "institucionSalud": null,
  "antecedentes": null,
  "observaciones": null,
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "ultimaActualizacion": "2026-12-01T12:00:00Z"
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | Acceso o rol insuficiente |
| 404 | Persona inexistente si supera el control de acceso; ficha sin datos: 404 sin cuerpo |

## PUT `/familiares/:id/ficha-medica`

Crea o reemplaza la ficha y sus listas en una transacción; registra edición en bitácora

**Permisos:** Miembro vigente titular, administrador o cocuidador.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "tipoSanguineo": "O+",
  "alergias": [
    {
      "nombre": "Penicilina",
      "severidad": "grave"
    }
  ],
  "enfermedades": [
    {
      "nombre": "Hipertensión",
      "notas": null
    }
  ],
  "medicoTratante": null,
  "institucionSalud": null,
  "antecedentes": null,
  "observaciones": null
}
```

**Respuesta 200:**

```json
{
  "tipoSanguineo": "O+",
  "alergias": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "nombre": "Penicilina",
      "severidad": "grave"
    }
  ],
  "enfermedades": [
    {
      "id": "33333333-3333-4333-8333-333333333333",
      "nombre": "Hipertensión",
      "notas": null
    }
  ],
  "medicoTratante": null,
  "institucionSalud": null,
  "antecedentes": null,
  "observaciones": null,
  "familiarID": "11111111-1111-4111-8111-111111111111",
  "ultimaActualizacion": "2026-12-01T12:00:00Z"
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente o inválida |
| 403 | Acceso o rol insuficiente |
| 404 | Persona inexistente si supera el control de acceso |
| 409 | Identificador repetido |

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

Una persona sin membresía vigente recibe 403 antes de comprobar si existe. No hay DELETE de ficha en este módulo. `X-Dispositivo` es opcional para información de sesión; se usa User-Agent como alternativa.
