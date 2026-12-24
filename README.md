# CorrectorIA

Extensión de Google Chrome (Manifest V3) que corrige y reescribe tu texto mientras escribes en cualquier sitio web: Facebook, Instagram web, X, LinkedIn, WhatsApp Web, Gmail, foros y formularios. Incluye un diccionario interno que funciona sin internet, y admite IA local o por API.

![Vista previa de un texto humanizado con CorrectorIA](docs/capturas/humanizar.png)

**[Guía de uso con capturas](docs/GUIA.md)**

<details>
<summary><b>Más capturas: errores, sugerencias y traducción</b></summary>

**Errores subrayados mientras escribes:**

![Errores subrayados](docs/capturas/subrayado.png)

**Sugerencia al hacer clic en una palabra:**

![Tarjeta de sugerencia](docs/capturas/tarjeta.png)

**Traducir todo el campo:**

![Traducción al inglés](docs/capturas/traducir.png)

</details>

## Instalación

1. Guarda la carpeta `CorrectorIA` en un lugar fijo (no la borres después).
2. Abre `chrome://extensions` en Chrome.
3. Activa **Modo de desarrollador** (arriba a la derecha).
4. Pulsa **Cargar descomprimida** y elige la carpeta `CorrectorIA`.
5. Se abrirá la página de **Opciones**. Fija el ícono en la barra de Chrome (ícono de pieza de puzle → chincheta).

## Cómo se usa

**Modo sugerencias (autocorrección apagada, por defecto)**
- Los errores se subrayan: rojo = ortografía, azul = gramática, morado = estilo.
- Haz clic en una palabra subrayada para ver la tarjeta: **Corregir**, **Ignorar** o **Añadir al diccionario**. Si hay varias sugerencias, haz clic en la que quieras.
- El botón verde con el número de errores (esquina del campo) abre el panel:
  - **Corregir todo**: aplica solo ortografía y gramática y mantiene tu texto.
  - **Reemplazar todo (humanizado)**: la IA reescribe todo el texto para que suene natural. Verás una vista previa con lo que se quita (rojo) y lo que se añade (verde) antes de aceptar. Puedes **Regenerar**, cambiar de modo o **Cancelar**.
  - **Traducir todo**: traduce el campo completo al idioma de "Traducir a" en Opciones (inglés por defecto), con la misma vista previa. Usa el **Proveedor de IA**.
  - Después de reemplazar aparece **Deshacer**.

**Modo autocorrección (encendido)**
- Corrige sola la ortografía cuando terminas una palabra y haces una pausa. El texto pegado se subraya, pero no se cambia solo. Muestra lo que cambió con un botón **Deshacer** (lo que deshaces no se vuelve a corregir en esa página).
- Se enciende o apaga desde el popup, en Opciones o con **Alt+Shift+A**.

**Mini menú al seleccionar texto**: Humanizar, Corregir, Parafrasear, Formal, Resumir y Traducir.

**Modos de reescritura**: Humanizar, Estándar, Fluido, Formal, Informal, Simple, Creativo, Acortar y Expandir, con nivel de cambio Poco / Medio / Mucho.

**Atajos**: Alt+Shift+A (autocorrección), Alt+Shift+H (humanizar), Alt+Shift+C (corregir todo). Se cambian en `chrome://extensions/shortcuts`.

## Motores

| Motor | Coste | Privacidad | Para qué |
|---|---|---|---|
| Diccionario interno | Gratis | 100 % local | Ortografía y puntuación básica en español e inglés, sin instalar nada |
| LanguageTool público | Gratis (con límite de peticiones por minuto) | En línea | Corrección mientras escribes |
| LanguageTool local | Gratis | 100 % local | Corrección mientras escribes, sin internet |
| Ollama / LM Studio | Gratis | 100 % local | Corregir, humanizar y reescribir |
| OpenAI, Claude, Gemini, OpenRouter, Groq | Según uso | En línea | Corregir, humanizar y reescribir |
| Personalizado (compatible OpenAI) | — | Según la URL | Cualquier servidor compatible |

La corrección mientras escribes usa el motor elegido en "Motor de corrección". Humanizar y reescribir siempre usan el **Proveedor de IA**. El motor predeterminado es el diccionario interno. Si el motor elegido falla, se usa el diccionario interno y se avisa: el texto nunca se envía a otro servicio.

### Diccionario interno (gratis y sin internet)

Viene incluido en la extensión: elige **Diccionario interno** en "Motor de corrección". Funciona en español e inglés y nunca usa la red ni otro motor. Detecta:

- Palabras mal escritas, con varias sugerencias de lo que quisiste escribir.
- Palabras pegadas (`holamundo` → `hola mundo`) e incompletas (`mañan` → `mañana`).
- Puntuación: espacios de más o de menos junto a los signos, signos repetidos y mayúscula al empezar una frase. En español, también `¿` y `¡` de apertura y la tilde de `qué`, `cómo` o `cuándo` cuando abren una pregunta.

La autocorrección solo cambia sola las palabras con una sugerencia clara; la puntuación se aplica con **Corregir** o **Corregir todo**. Para gramática de verdad (concordancia, tiempos verbales), instala LanguageTool local.

### LanguageTool local (gratis y sin internet)

Con Docker:
```
docker run -d --name languagetool -p 8081:8010 --restart unless-stopped erikvl87/languagetool
```
Con Java 17+: descarga LanguageTool desde languagetool.org, descomprímelo y ejecuta:
```
java -cp languagetool-server.jar org.languagetool.server.HTTPServer --port 8081 --allow-origin "*"
```
En Opciones elige **LanguageTool local** y pulsa **Probar**.

### Ollama

1. Instala Ollama y descarga un modelo que escriba bien en español: `ollama pull qwen2.5:7b` (o `gemma3:4b` si tu PC es más modesta).
2. Permite las peticiones de la extensión y reinicia Ollama:
   - Windows: `setx OLLAMA_ORIGINS "chrome-extension://*"` y luego cierra y vuelve a abrir Ollama.
   - macOS: `launchctl setenv OLLAMA_ORIGINS "chrome-extension://*"`
   - Linux: `sudo systemctl edit ollama` y añade `Environment="OLLAMA_ORIGINS=chrome-extension://*"` bajo `[Service]`.
3. En Opciones elige **Ollama**, pulsa **Detectar modelos** y luego **Probar conexión**.

### LM Studio

Pestaña **Developer** → carga un modelo → **Start Server** y activa **Enable CORS**. URL: `http://localhost:1234/v1`.

### APIs

Elige el proveedor, pega tu clave API, pulsa **Detectar modelos** o escribe el modelo, y **Probar conexión**. Las claves se guardan solo en tu navegador (`chrome.storage.local`), las páginas web no pueden leerlas y se envían únicamente al proveedor elegido.

## Privacidad y seguridad

- No se revisan los campos que se identifican como contraseña, tarjeta, código de seguridad o documento de identidad, ni los editores de código. La detección usa el tipo, nombre y etiqueta del campo, así que un campo mal etiquetado podría no reconocerse: desactiva la extensión en esos sitios.
- El texto solo se envía al motor que tú eliges. Con el diccionario interno, LanguageTool local, Ollama o LM Studio no sale de tu PC.
- Con un motor en línea, enfocar un campo no envía nada: se revisa cuando escribes o pulsas **Revisar ahora**.
- En correos, el hilo citado y la firma no se revisan.
- Desactivar un sitio, desde el popup o en Opciones, también cubre sus iframes.

## Limitaciones conocidas

- Google Docs dibuja el texto de forma especial y no es compatible.
- **Reemplazar todo** no está disponible si el campo tiene imágenes, enlaces, listas, firma o texto citado: selecciona solo el texto que quieres reescribir. La negrita y la cursiva se pierden al reemplazar, y **Deshacer** las recupera.
- En algunos editores muy personalizados el reemplazo puede comportarse distinto; usa **Deshacer** si algo sale mal.
- El LanguageTool público tiene límite de peticiones; si escribes mucho y ves avisos, usa el local.

## Archivos

```
manifest.json        Configuración de la extensión
shared.js            Ajustes compartidos y proveedores
background.js        Motores: LanguageTool, Ollama, LM Studio y APIs
content.js           Subrayado, tarjeta, panel, autocorrección y mini menú
popup/               Ventana del ícono
options/             Página de opciones
icons/               Íconos
docs/                Guía de uso y capturas
tests/               Pruebas sin dependencias: node tests/run.js
PRIVACY.md           Política de privacidad
vendor/              nspell 2.1.5 (corrector del motor interno, MIT)
dict/                Diccionarios Hunspell es y en, con sus licencias
```

## Licencia

El código de CorrectorIA usa la licencia [MIT](LICENSE). Los componentes de terceros conservan las suyas: nspell es MIT (en `vendor/`), el diccionario español es [GPL/LGPL/MPL](dict/LICENSE-es.txt) y el inglés, [MIT/BSD](dict/LICENSE-en.txt).
