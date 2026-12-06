# Autenticación (`/auth`)

Inicio de sesión con el número de teléfono y un código de un solo uso (OTP).
Al verificarlo, la API entrega un token opaco ligado al dispositivo. Ese token
se envía en `Authorization: Bearer` en el resto de las rutas. Las reglas
comunes están en [convenciones.md](convenciones.md).

- El código tiene 6 dígitos y vence en 5 minutos. Se bloquea tras 5 intentos
  fallidos.
- Pedir un código nuevo invalida el anterior del mismo teléfono.
- En la base solo se guardan el HMAC del código y el hash SHA-256 del token.
- Todavía no hay proveedor SMS: el código se escribe en la consola del
  servidor.
- Pedir y verificar códigos tiene límite de frecuencia (ver
  [Límites de frecuencia](#límites-de-frecuencia)).
- Las sesiones activas de la cuenta se listan y cierran con `/cuenta/sesiones`,
  que no forma parte de este documento.

## Contrato HTTP

| Método | Ruta | Autenticación | Resultado |
| --- | --- | --- | --- |
| POST | `/auth/phone/request-code` | Pública | 200, `challengeId` |
| POST | `/auth/phone/verify-code` | Pública | 200, token y usuario |
| PUT | `/auth/rol-preferido` | Bearer | 200, rol guardado |
| DELETE | `/auth/logout` | Bearer | 204, sin cuerpo |

## POST `/auth/phone/request-code`

Genera un código para el teléfono. Acepta 10 dígitos, que se toman como un
número de México (`+52`), o un número internacional que empiece con `+`.

**Quién:** cualquiera, sin sesión.

```json
{ "phoneNumber": "8110000001" }
```

Respuesta 200:

```json
{ "challengeId": "24da9059-7e83-4192-8472-a64db9c7ae03" }
```

**Errores:** 400 si `phoneNumber` tiene menos de 10 o más de 20 caracteres
(`Datos inválidos`), o si no es un teléfono válido (`Número telefónico inválido`).
429 `Demasiados intentos. Espera un momento y vuelve a intentarlo.` si se
supera un límite, con `Retry-After`.

## POST `/auth/phone/verify-code`

Verifica el código y abre una sesión. Si el teléfono no tenía cuenta, la crea
con rol preferido `cuidador`. Si se envía `X-Dispositivo`, el nombre queda en
la sesión.

**Quién:** cualquiera, sin sesión.

```json
{ "challengeId": "24da9059-7e83-4192-8472-a64db9c7ae03", "code": "617766" }
```

Respuesta 200:

```json
{
  "token": "4eW1A4wC77DL3lvjTaiM7scC7KaUeTWsj5UXDzP6Pts",
  "user": { "id": "ef680428-7a4e-49a2-922b-43217646e5a7", "phoneNumber": "+528110000001" }
}
```

**Errores:** 400 `Datos inválidos` si `challengeId` no es UUID o `code` no
tiene 6 dígitos. 400 `Código inválido o expirado` si el código no coincide,
venció, ya se usó o se agotaron los 5 intentos. 429 si la misma IP pasa de 60
verificaciones en 15 minutos, con `Retry-After`.

## PUT `/auth/rol-preferido`

Guarda si la cuenta usa la app como cuidador o como persona que recibe
cuidados.

**Quién:** cualquier cuenta con sesión.

**Encabezados:** `Authorization: Bearer <token>`.

```json
{ "rolPreferido": "recibe_cuidados" }
```

Respuesta 200:

```json
{ "rolPreferido": "recibe_cuidados" }
```

**Errores:** 400 si `rolPreferido` no es `cuidador` ni `recibe_cuidados`.
401 sin token, o con un token revocado o vencido.

## DELETE `/auth/logout`

Revoca el token de esta sesión. Las demás sesiones de la cuenta siguen
abiertas. Si el token ya estaba revocado, también responde 204.

**Quién:** cualquier cuenta con sesión.

**Encabezados:** `Authorization: Bearer <token>`.

Respuesta 204, sin cuerpo. Después, ese token recibe 401
`Sesión inválida o vencida` en cualquier ruta.

**Errores:** 401 `Token requerido` si falta el encabezado o no es `Bearer`.

## Límites de frecuencia

| Ruta | Límite |
| --- | --- |
| `POST /auth/phone/request-code` | 1 código por teléfono por minuto |
| `POST /auth/phone/request-code` | 5 códigos por teléfono por hora |
| `POST /auth/phone/request-code` | 30 solicitudes por IP cada 15 minutos |
| `POST /auth/phone/verify-code` | 60 verificaciones por IP cada 15 minutos |

Al superar un límite, la respuesta es 429:

```json
{ "error": "Demasiados intentos. Espera un momento y vuelve a intentarlo." }
```

El encabezado `Retry-After` dice cuántos segundos faltan para volver a
intentar. Los contadores viven en la memoria del proceso: se reinician al
reiniciar la API y no se comparten entre varias instancias. Detrás de un proxy,
`TRUST_PROXY` indica cuántos saltos de proxy confiar para leer la IP real; con
`0` se usa la IP de la conexión.
