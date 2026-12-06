# Medicamentos — DOC-09

Todos los endpoints exigen `Authorization: Bearer <token>` mediante `requerirUsuario`. `requerirAcceso` verifica la pertenencia activa y vigente a la red del familiar en cada solicitud. GET admite titular, administrador, cocuidador, solo_lectura y temporal; POST, PUT y DELETE solo titular, administrador y cocuidador. El profesional no tiene acceso a este módulo. Usar `Accept: application/json` y, para POST/PUT, `Content-Type: application/json`. Los identificadores de ruta son UUID. GET y DELETE no requieren cuerpo. La falta de acceso devuelve 403 antes de consultar la existencia del recurso en el servicio.

Obligatorios: name (1–120), dose (cadena decimal positiva), startDate (YYYY-MM-DD real). Opcionales: id y recipientID (UUID; recipientID debe coincidir con la ruta, id debe coincidir en PUT); presentation (60), unit (10), frequency (60), scheduleTime (HH:mm de 24 horas), endDate (no anterior al inicio), indication (65535 bytes UTF-8), stock (cadena decimal no negativa), refillThresholdDays (entero 0–32767, defecto 5). Decimales: hasta 8 enteros y 2 decimales; respuestas con dos decimales. Los campos opcionales de contenido admiten null salvo el umbral; UUID opcionales no admiten null. Se rechazan campos desconocidos. PUT reemplaza los campos y restaura defaults de los omitidos.

## GET `/familiares/:id/medicamentos`

Lista medicamentos ordenados por nombre e ID; lista vacía si no hay tratamientos

**Permisos:** Titular, administrador, cocuidador, solo_lectura o temporal, con membresía activa y vigente.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`.

**Cuerpo de solicitud:**

Sin cuerpo.

**Respuesta 200:**

```json
[
  {
    "id": "22222222-2222-4222-8222-222222222222",
    "recipientID": "11111111-1111-4111-8111-111111111111",
    "name": "Medicamento de ejemplo",
    "presentation": "Tableta",
    "dose": "0.50",
    "unit": "mg",
    "frequency": "Según indicación médica",
    "scheduleTime": "08:00",
    "startDate": "2026-12-01",
    "endDate": null,
    "indication": null,
    "stock": "20.25",
    "refillThresholdDays": 5
  }
]
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente, inválida, revocada o expirada |
| 403 | Sin membresía activa y vigente o rol profesional |
| 404 | Persona no encontrada |

## POST `/familiares/:id/medicamentos`

Crea un tratamiento; genera UUID si no se proporciona

**Permisos:** Titular, administrador o cocuidador, con membresía activa y vigente.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "name": "Medicamento de ejemplo",
  "presentation": "Tableta",
  "dose": "0.50",
  "unit": "mg",
  "frequency": "Según indicación médica",
  "scheduleTime": "08:00",
  "startDate": "2026-12-01",
  "endDate": null,
  "indication": null,
  "stock": "20.25",
  "refillThresholdDays": 5
}
```

**Respuesta 201:**

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "recipientID": "11111111-1111-4111-8111-111111111111",
  "name": "Medicamento de ejemplo",
  "presentation": "Tableta",
  "dose": "0.50",
  "unit": "mg",
  "frequency": "Según indicación médica",
  "scheduleTime": "08:00",
  "startDate": "2026-12-01",
  "endDate": null,
  "indication": null,
  "stock": "20.25",
  "refillThresholdDays": 5
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente, inválida, revocada o expirada |
| 403 | Sin membresía activa y vigente o rol sin permiso de edición |
| 404 | Persona no encontrada |
| 409 | UUID de medicamento duplicado |

## PUT `/familiares/:id/medicamentos/:medicamentoId`

Reemplaza un tratamiento del familiar

**Permisos:** Titular, administrador o cocuidador, con membresía activa y vigente.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`; `Content-Type: application/json`.

**Cuerpo de solicitud:**

```json
{
  "name": "Medicamento de ejemplo",
  "presentation": "Tableta",
  "dose": "0.50",
  "unit": "mg",
  "frequency": "Según indicación médica",
  "scheduleTime": "08:00",
  "startDate": "2026-12-01",
  "endDate": null,
  "indication": null,
  "stock": "20.25",
  "refillThresholdDays": 5
}
```

**Respuesta 200:**

```json
{
  "id": "22222222-2222-4222-8222-222222222222",
  "recipientID": "11111111-1111-4111-8111-111111111111",
  "name": "Medicamento de ejemplo",
  "presentation": "Tableta",
  "dose": "0.50",
  "unit": "mg",
  "frequency": "Según indicación médica",
  "scheduleTime": "08:00",
  "startDate": "2026-12-01",
  "endDate": null,
  "indication": null,
  "stock": "20.25",
  "refillThresholdDays": 5
}
```

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente, inválida, revocada o expirada |
| 403 | Sin membresía activa y vigente o rol sin permiso de edición |
| 404 | Persona o medicamento no encontrado para ese familiar |

## DELETE `/familiares/:id/medicamentos/:medicamentoId`

Elimina el medicamento del familiar

**Permisos:** Titular, administrador o cocuidador, con membresía activa y vigente.

**Encabezados:** `Accept: application/json`; `Authorization: Bearer <token>`.

**Cuerpo de solicitud:**

Sin cuerpo.

**Respuesta 204:**

Sin cuerpo.

**Errores:**

| Código | Condición |
| --- | --- |
| 400 | UUID o datos inválidos |
| 401 | Sesión ausente, inválida, revocada o expirada |
| 403 | Sin membresía activa y vigente o rol sin permiso de edición |
| 404 | Persona o medicamento no encontrado para ese familiar |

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

JSON mal formado: `{"error":"JSON mal formado"}` (400). Los errores de negocio usan `{"error":"mensaje"}`; los errores inesperados devuelven 500 con `{"error":"Error interno del servidor"}`. 

Ejemplos de errores de acceso: `{"error":"Inicia sesión para continuar"}` (401), `{"error":"No tienes acceso a esta persona"}` (403), `{"error":"Tu rol no permite editar esta información"}` (403, escritura).

## Persistencia y pruebas

Usa la tabla existente de Aiven mediante Prisma: DECIMAL(10,2), DATE, umbral por defecto 5 y relación con el familiar. `scheduleTime` corresponde a `horario`. El umbral no genera avisos automáticos. El registro de tomas pertenece a un router separado (`tomas`), fuera de DOC-09. No se modifica Aiven. Ejecutar `npm ci`, `npm run typecheck`, `npm run build` y `npm run dev`. La suite `npm run test:medicamentos` requiere `TEST_DATABASE_URL` local con nombre terminado en `_test` y las fixtures de `test/fixtures/`. No ejecutar resets ni `prisma db push` contra Aiven. Consultar `src/database/prisma/sql/inspeccionar-medicamentos.sql` para inspección de solo lectura. No se ejecutaron pruebas en esta documentación.
