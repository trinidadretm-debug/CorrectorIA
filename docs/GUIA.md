# Guía de uso de CorrectorIA

Las capturas son de la extensión funcionando en una página de demostración. En las de humanizar y traducir, la respuesta de la IA es un ejemplo: la tuya dependerá del modelo que uses.

- [Primeros pasos](#primeros-pasos)
- [Corregir mientras escribes](#corregir-mientras-escribes)
- [Corregir todo el texto](#corregir-todo-el-texto)
- [Humanizar y reescribir](#humanizar-y-reescribir)
- [Traducir](#traducir)
- [Trabajar solo con una parte](#trabajar-solo-con-una-parte)
- [Autocorrección](#autocorrección)
- [Elegir el motor de corrección](#elegir-el-motor-de-corrección)
- [Conectar una IA](#conectar-una-ia)
- [Atajos de teclado](#atajos-de-teclado)
- [Problemas frecuentes](#problemas-frecuentes)

## Primeros pasos

1. En GitHub, pulsa **Code → Download ZIP** y descomprime el archivo en una carpeta fija.
2. Abre `chrome://extensions` y activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y elige la carpeta que contiene `manifest.json`.
4. Recarga las pestañas que ya tenías abiertas.

La corrección funciona desde el primer momento, sin internet ni cuentas. Para humanizar, reescribir y traducir hace falta [conectar una IA](#conectar-una-ia).

Pulsa el ícono de la extensión para ver los ajustes rápidos. Desde ahí también puedes desactivarla en el sitio que estás visitando.

<img src="capturas/popup.png" alt="Ventana del ícono con los ajustes rápidos" width="300">

## Corregir mientras escribes

Escribe con normalidad y haz una breve pausa. Los errores se subrayan: **rojo** para ortografía, **azul** para gramática y puntuación, **morado** para estilo. El botón verde muestra cuántos hay.

![Errores subrayados y botón con el número de errores](capturas/subrayado.png)

Haz clic en una palabra subrayada para ver la sugerencia:

- **Corregir** aplica el cambio.
- **Ignorar** quita el aviso.
- **Añadir al diccionario** hace que esa palabra no vuelva a marcarse. Sirve para nombres propios y tecnicismos.

![Tarjeta con la sugerencia para una palabra](capturas/tarjeta.png)

## Corregir todo el texto

Pulsa el botón verde para abrir el panel. **Corregir todo** aplica las correcciones de ortografía, gramática y puntuación sin reescribir tus frases. También puedes pulsar una sola sugerencia de la lista.

![Panel con las acciones, los modos y las sugerencias](capturas/panel.png)

## Humanizar y reescribir

1. Abre el panel y elige un **modo**: Humanizar, Estándar, Fluido, Formal, Informal, Simple, Creativo, Acortar o Expandir.
2. Ajusta **Cambio** entre Poco y Mucho.
3. Pulsa **Reemplazar todo**.
4. Revisa la vista previa: en rojo lo que se quita y en verde lo que se añade.
5. Pulsa **Aceptar y reemplazar**, **Regenerar** para otra versión o **Cancelar**.

Nada cambia en tu texto hasta que aceptas. Después aparece **Deshacer**.

![Vista previa de un texto humanizado](capturas/humanizar.png)

## Traducir

Pulsa **Traducir todo** en el panel, revisa la vista previa y acepta. El idioma de destino es inglés; cámbialo en **Opciones → Traducir a**.

![Vista previa de una traducción al inglés](capturas/traducir.png)

## Trabajar solo con una parte

Selecciona unas palabras o una frase dentro del campo. Aparece un menú con **Humanizar**, **Corregir**, **Parafrasear**, **Formal**, **Resumir** y **Traducir**, que actúan solo sobre lo seleccionado.

![Menú que aparece al seleccionar texto](capturas/menu.png)

## Autocorrección

Viene apagada. Al encenderla, desde el ícono o con **Alt+Shift+A**, las palabras con una corrección clara se cambian solas cuando haces una pausa. Un aviso indica cuántas se han corregido y permite **Deshacer**.

![Aviso de dos palabras corregidas con el botón Deshacer](capturas/autocorreccion.png)

## Elegir el motor de corrección

En **Opciones → Motor de corrección** decides quién revisa lo que escribes. Empieza con el diccionario interno. Para detectar mejor los errores de gramática, usa LanguageTool; el [README](../README.md#languagetool-local-gratis-y-sin-internet) explica cómo instalarlo en tu PC.

![Lista de motores de corrección](capturas/motor.png)

## Conectar una IA

En **Opciones → Proveedor de IA**, elige un proveedor, rellena sus datos y pulsa **Probar conexión**.

![Formulario del proveedor de IA](capturas/proveedor.png)

**En línea** (OpenAI, Claude, Gemini, OpenRouter, Groq): pega tu clave API y pulsa **Detectar modelos** para elegir uno. El texto que reescribas o traduzcas se envía a ese proveedor.

**En tu PC** (el texto no sale de tu equipo):

| Programa | Proveedor en Opciones | URL | Modelo |
|---|---|---|---|
| Ollama | Ollama | `http://localhost:11434` | El que hayas descargado |
| LM Studio | LM Studio | `http://localhost:1234/v1` | El que hayas cargado |

Ollama necesita además [permitir la extensión](../README.md#ollama).

## Atajos de teclado

| Atajo | Acción |
|---|---|
| Alt+Shift+A | Encender o apagar la autocorrección |
| Alt+Shift+H | Humanizar |
| Alt+Shift+C | Corregir todo |

Puedes cambiarlos en `chrome://extensions/shortcuts`.

## Problemas frecuentes

| Qué pasa | Qué hacer |
|---|---|
| No aparece nada al escribir | Recarga la página y comprueba en el ícono que el sitio está activado. Google Docs no es compatible. |
| No subraya una palabra mal escrita | Puede existir con otro sentido, como `salio` en la captura. El diccionario interno no analiza la gramática: prueba LanguageTool. |
| Error 404 o modelo no disponible | Pulsa **Detectar modelos** y elige otro. |
| Ollama rechaza la conexión | Configura `OLLAMA_ORIGINS` como indica el [README](../README.md#ollama) y reinicia Ollama. |
| **Reemplazar todo** no está disponible | El campo tiene imágenes, enlaces, listas, firma o citas. Selecciona solo el texto que quieras cambiar. |
| Actualicé la carpeta y sigue igual | Pulsa el botón de recargar de la extensión en `chrome://extensions` y recarga la página. |
