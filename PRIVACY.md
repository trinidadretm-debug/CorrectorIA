# Política de privacidad de CorrectorIA

CorrectorIA no tiene servidores propios, no usa analítica y no vende ni comparte datos.

## Qué texto se procesa

La extensión lee el texto de los campos editables de las páginas que visitas para revisarlo. No revisa los campos que identifica como contraseña, tarjeta, código de seguridad o documento de identidad, ni los editores de código, ni los sitios que desactives. La detección depende de cómo esté etiquetado cada campo, así que un campo mal etiquetado podría no reconocerse.

## A dónde va

Depende del motor que elijas:

| Motor | Destino del texto |
|---|---|
| Diccionario interno (predeterminado) | No sale de tu equipo |
| LanguageTool local, Ollama, LM Studio | El servidor de la URL que configures; por defecto, tu propio equipo |
| LanguageTool público | languagetool.org |
| OpenAI, Anthropic, Google Gemini, OpenRouter, Groq | El proveedor que elijas, usando tu clave API |
| Personalizado | La URL que configures |

Cada servicio externo aplica su propia política de privacidad. Si el motor elegido falla, la extensión solo recurre al diccionario interno; nunca envía el texto a otro servicio.

## Qué se guarda

En tu navegador, con `chrome.storage`: ajustes, claves API, diccionario personal, sitios desactivados y contadores diarios. Las páginas web no tienen acceso a las claves. Las sugerencias revisadas se guardan temporalmente en memoria mientras la página está abierta.

## Permisos

- `storage`: guardar los ajustes.
- Acceso a todos los sitios: revisar campos en cualquier página y conectar con el motor que elijas, incluidos servidores locales y direcciones personalizadas.

## Cómo borrar tus datos

Pulsa **Restablecer** en Opciones o desinstala la extensión.
