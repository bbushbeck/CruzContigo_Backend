# Convenciones de la API

Reglas comunes a todos los módulos. Cada documento de endpoints
(`auth.md`, `familiares.md`, `red.md`, `accesos.md`, `contactos.md`) las da por
sabidas y solo anota lo propio de cada ruta.

Los ejemplos de respuesta de estos documentos se obtuvieron llamando a la API
de la rama `feat/bitacora` contra una base MySQL local de pruebas, con datos
ficticios. No se usó la base de Aiven.

## Formato

- Cuerpos y respuestas en JSON (`Content-Type: application/json`), en UTF-8.
- Límite de cuerpo: 100 KB.
- Fechas con hora en ISO 8601 UTC y sin milisegundos: `2026-12-06T19:15:44Z`.
- Identificadores UUID en minúsculas. Un UUID mal formado en la ruta responde
  400 `Datos inválidos`.
- Los teléfonos de otras personas se devuelven enmascarados: `•••• 0002`.

## Encabezados

| Encabezado | Uso |
| --- | --- |
| `Authorization: Bearer <token>` | Token que entrega `POST /auth/phone/verify-code`. Lo exigen todas las rutas salvo las que el documento de cada módulo marca como públicas. |
| `X-Dispositivo` | Opcional. Nombre del dispositivo (máximo 80 caracteres). Se guarda en la sesión y en la bitácora. Si falta, se usa `User-Agent`. |
| `Content-Type: application/json` | En POST y PUT con cuerpo. |

La sesión vence tras 15 minutos sin peticiones (RNF-01). La API revoca ese
token y responde 401. También responde 401 si la sesión se cerró desde otro
dispositivo (HU-27).

## Errores

Todo error responde con `{ "error": "mensaje" }`. Los de validación agregan
`detalles`, con los mensajes por campo:

```json
{
  "error": "Datos inválidos",
  "detalles": { "telefono": ["El teléfono debe tener 10 dígitos"] }
}
```

| Código | Cuándo |
| --- | --- |
| 400 | Cuerpo o parámetros inválidos (`Datos inválidos`), JSON mal formado (`JSON mal formado`) o una regla de negocio, como invitarse a sí mismo. |
| 401 | Falta el token cuando se exige (`Inicia sesión para continuar`), el encabezado no es `Bearer` (`Sesión inválida`), o el token está revocado o vencido (`Sesión inválida o vencida`, `La sesión expiró. Vuelve a iniciar sesión`). |
| 403 | La cuenta no tiene el rol que pide la ruta. En las rutas `/familiares/:id/...` también se responde 403 (`No tienes acceso a esta persona`) cuando la persona no existe, para no revelar qué identificadores existen. |
| 404 | El recurso hijo no existe: contacto, invitación, acceso. |
| 409 | Conflicto con el estado actual: duplicado, límite alcanzado, lista desactualizada. |
| 410 | Invitación vencida, ya usada o que dejó de valer. |
| 413 | El cuerpo pasa de 100 KB (`El contenido enviado es demasiado grande`). |
| 429 | Demasiadas peticiones en `/auth/phone/request-code` o `/auth/phone/verify-code` (`Demasiados intentos. Espera un momento y vuelve a intentarlo.`). El encabezado `Retry-After` dice cuántos segundos esperar. Los límites están en [auth.md](auth.md#límites-de-frecuencia). |
| 500 | Error inesperado (`Error interno del servidor`). |

## Roles y permisos

Cada cuenta tiene un rol por persona cuidada, guardado en `miembro_red`. Los
permisos se consultan en la base en cada petición, sin caché: una revocación
se aplica desde la siguiente petición (RNF-05). Un acceso con `venceEn` en el
pasado deja de contar.

| Rol | Qué puede hacer |
| --- | --- |
| `titular` | La propia persona cuidada con cuenta. Decide quién accede a sus datos. |
| `administrador` | Quien registró a la persona, o alguien invitado con ese rol. Gestiona los accesos solo si la persona no tiene titular. |
| `cocuidador` | Lee y edita los datos de cuidado. |
| `solo_lectura` | Solo lee. |
| `temporal` | Lee y escribe recordatorios, contactos y diario hasta `venceEn`. No ve la red. La ficha médica solo con `permisoFicha: true`. |
| `profesional` | Requiere un convenio institucional vigente. Solo lee la ficha médica, sin el teléfono de la persona, y cada lectura queda en la bitácora. |

Los documentos de cada módulo usan estos nombres para los grupos de permisos:

- **Gestor**: la persona `titular`. Si no tiene, sus `administrador`.
- **Integrante**: cualquier rol vigente salvo `profesional`.
- **Editor**: `titular`, `administrador` o `cocuidador`.
