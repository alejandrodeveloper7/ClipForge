// Every text of the interface, [English, Spanish] side by side. `TEXTS` has the shape that the common base expects.
const ALL = {
  // toolbar and opening
  open: ['Open video', 'Abrir vídeo'], openTip: ['Open a video (Ctrl+O)', 'Abrir un vídeo (Ctrl+O)'], source: ['Source', 'Original'], result: ['Result', 'Resultado'], resultTip: ['The file as it will be exported, in a loop', 'El archivo tal como se exportará, en bucle'],
  dropHere: ['Drop a video', 'Suelta aquí un vídeo'], or: ['or', 'o'], browse: ['browse for one', 'búscalo en tu PC'], formats: ['MP4, MKV, MOV, WebM, AVI… from OBS, Unity Recorder, Kdenlive or your phone', 'MP4, MKV, MOV, WebM, AVI… de OBS, Unity Recorder, Kdenlive o tu móvil'], dropOpen: ['Drop to open', 'Suelta para abrir'],
  opening: ['Opening…', 'Abriendo…'], preparing: ['Preparing a preview of this format…', 'Preparando una vista previa de este formato…'], videos: ['Videos', 'Vídeos'], images: ['Images', 'Imágenes'], allFiles: ['All files', 'Todos los archivos'],
  waitExport: ['Wait for the export to finish, or cancel it.', 'Espera a que termine la exportación, o cancélala.'], openFailed: [(e) => `Could not open the video. ${e}`, (e) => `No se ha podido abrir el vídeo. ${e}`], noVideo: ['There is no video in that file.', 'Ese archivo no tiene vídeo.'],
  noPreview: ['The preview could not be made.', 'No se ha podido hacer la vista previa.'], noLength: ['The length of the video is unknown.', 'No se sabe cuánto dura el vídeo.'],

  // time
  playTip: ['Play the selection in a loop (Space)', 'Reproducir la selección en bucle (Espacio)'], setIn: ['Set start', 'Inicio aquí'], setInTip: ['Start the clip here (I)', 'Empezar el clip aquí (I)'], setOut: ['Set end', 'Final aquí'], setOutTip: ['End the clip here (O)', 'Terminar el clip aquí (O)'],
  inTip: ['Start of the clip', 'Inicio del clip'], outTip: ['End of the clip', 'Final del clip'], to: ['to', 'a'], addPart: ['Add part', 'Añadir parte'], addPartTip: ['Select one more part of the video. The clip plays all of them in a row (N)', 'Selecciona otra parte del vídeo. El clip las reproduce todas seguidas (N)'], removePart: ['Remove this part (Delete)', 'Quitar esta parte (Supr)'],
  zoomClip: ['Zoom to clip', 'Ver el clip'], zoomClipTip: ['Zoom the timeline to the selection (Z). The wheel also zooms.', 'Acercar la línea de tiempo a la selección (Z). También con la rueda.'], zoomAll: ['Whole video', 'Ver todo'], zoomAllTip: ['Show the whole video in the timeline', 'Mostrar el vídeo entero en la línea de tiempo'], selectAll: ['Select all', 'Seleccionar todo'], selectAllTip: ['Select the whole video (Ctrl+A)', 'Seleccionar el vídeo entero (Ctrl+A)'],
  timelineTip: ['Wheel: zoom. Right-drag: move along the video. Shift-drag: select another part.', 'Rueda: acercar. Arrastrar con el botón derecho: moverse por el vídeo. Mayús y arrastrar: seleccionar otra parte.'], overviewTip: ['The whole video. Drag the box to move the zoomed part.', 'El vídeo entero. Arrastra el recuadro para mover la parte ampliada.'],
  parts: [(n) => `${n} parts`, (n) => `${n} partes`], zoomNote: [(x) => `Zoom ${x}× · right-drag to move`, (x) => `Zoom ${x}× · arrastra con el botón derecho para moverte`],
  maxParts: [(n) => `A clip can have up to ${n} parts.`, (n) => `Un clip puede tener hasta ${n} partes.`], allSelected: ['The whole video is selected. Shorten the selection first, then add another part.', 'Está seleccionado el vídeo entero. Acorta antes la selección y luego añade otra parte.'],

  // places, format and area
  shareOn: ['Share on', 'Compartir en'], shareTip: ['Sets the size and the limits of that place', 'Pone el tamaño y los límites de ese sitio'], anywhere: ['Anywhere', 'Cualquier sitio'], 'net.steam': ['Steam page', 'Página de Steam'], 'net.itch': ['itch.io page', 'Página de itch.io'],
  'net.noPremium': ['without Premium', 'sin Premium'], 'net.noNitro': ['without Nitro', 'sin Nitro'], 'net.steamPage': ['all the images of the page together: 15 MB', 'todas las imágenes de la página juntas: 15 MB'],
  frames: [(n) => `${n} frames`, (n) => `${n} fotogramas`], limits: [(list, note) => `Up to ${list.join(' and ')}${note ? `, ${note}` : ''}.`, (list, note) => `Hasta ${list.join(' y ')}${note ? `, ${note}` : ''}.`],
  tooLong: [(name, max, is) => `${name} takes up to ${max} and this clip lasts ${is}.`, (name, max, is) => `${name} admite hasta ${max} y este clip dura ${is}.`], tooManyFrames: [(name, n, s) => `${name} takes GIFs of up to ${n} frames: ${s} s at this frame rate.`, (name, n, s) => `${name} admite GIF de hasta ${n} fotogramas: ${s} s a esta velocidad.`],
  format: ['Format', 'Formato'], mp4Tip: ['Short video, with sound', 'Vídeo corto, con sonido'], area: ['Area', 'Zona'], full: ['Full', 'Toda'], fullTip: ['The whole image', 'La imagen entera'], free: ['Free', 'Libre'], freeTip: ['Any rectangle: drag it on the video', 'Cualquier rectángulo: dibújalo sobre el vídeo'], verticalTip: ['Vertical, for shorts', 'Vertical, para shorts'],

  // quality and size
  quality: ['Quality', 'Calidad'], width: ['Width', 'Ancho'], fps: ['Frame rate', 'Fotogramas'], colors: ['Colors', 'Colores'], dither: ['Dithering', 'Tramado'], ditherTip: ['How missing colors are simulated', 'Cómo se imitan los colores que faltan'], smooth: ['Smooth', 'Suave'], pattern: ['Pattern (often smaller)', 'Patrón (suele pesar menos)'], off: ['Off (flat art)', 'Sin tramado (colores planos)'],
  sound: ['Keep the sound', 'Mantener el sonido'], original: ['Original', 'Original'], enlarged: [(w) => `${w} px (enlarged)`, (w) => `${w} px (ampliado)`],
  maxSize: ['Maximum size', 'Tamaño máximo'], noLimit: ['No limit', 'Sin límite'], other: ['Other…', 'Otro…'], maxHint: ['Quality goes down only as much as needed.', 'La calidad baja solo lo necesario.'],

  // logo
  logo: ['Logo', 'Logo'], addLogo: ['Add my logo', 'Añadir mi logo'], image: ['Image', 'Imagen'], noImage: ['No image', 'Sin imagen'], change: ['Change', 'Cambiar'], corner: ['Corner', 'Esquina'], br: ['Bottom right', 'Abajo a la derecha'], bl: ['Bottom left', 'Abajo a la izquierda'], tr: ['Top right', 'Arriba a la derecha'], tl: ['Top left', 'Arriba a la izquierda'],
  size: ['Size', 'Tamaño'], small: ['Small', 'Pequeño'], medium: ['Medium', 'Mediano'], large: ['Large', 'Grande'], opacity: ['Opacity', 'Opacidad'], badImage: ['That image could not be opened. Use a PNG, JPG or WebP file.', 'No se ha podido abrir esa imagen. Usa un archivo PNG, JPG o WebP.'],

  // estimate, preview and export
  upTo: [(s) => `up to ${s}`, (s) => `hasta ${s}`], about: [(s) => `about ${s}`, (s) => `unos ${s}`], estimating: ['estimating…', 'calculando…'],
  reduced: [(s) => `Reduced a lot to fit in ${s}. A shorter clip or a smaller area will look better.`, (s) => `Se ha reducido mucho para caber en ${s}. Un clip más corto o una zona más pequeña se verán mejor.`],
  wouldBe: [(s) => `At this quality it would be about ${s}. Shorten the clip or use MP4 for a good result.`, (s) => `Con esta calidad pesaría unos ${s}. Acorta el clip o usa MP4 para que quede bien.`], longGif: [(s) => `A ${s} s GIF gets very big. Select a shorter part, or use MP4.`, (s) => `Un GIF de ${s} s pesa mucho. Selecciona una parte más corta o usa MP4.`],
  preview: ['Preview', 'Vista previa'], previewTip: ['Make the file and play it here before saving (Ctrl+P)', 'Hacer el archivo y verlo aquí antes de guardarlo (Ctrl+P)'], export: ['Export', 'Exportar'], exportTip: ['Save the clip (Ctrl+E)', 'Guardar el clip (Ctrl+E)'], cancel: ['Cancel', 'Cancelar'], cancelled: ['Cancelled.', 'Cancelado.'],
  encoding: ['Encoding', 'Creando el archivo'], adjusting: ['Adjusting to the size limit', 'Ajustando al tamaño máximo'], adjustingTry: [(n) => `Adjusting to the size limit, try ${n}`, (n) => `Ajustando al tamaño máximo, intento ${n}`],
  tooBig: [(s, sec) => `It does not fit in ${s} even at the lowest quality. Shorten it to about ${sec} s, or raise the limit.`, (s, sec) => `No cabe en ${s} ni con la calidad más baja. Acórtalo a unos ${sec} s o sube el límite.`], encodeFailed: [(e) => `Encoding failed. ${e}`, (e) => `No se ha podido crear el archivo. ${e}`],
  notHere: ['This preview cannot be played here, but the file is fine.', 'Esta vista previa no se puede reproducir aquí, pero el archivo está bien.'], isOriginal: ['Choose another name: that is the original video.', 'Elige otro nombre: ese es el vídeo original.'], saveFailed: [(e) => `Could not save. ${e}`, (e) => `No se ha podido guardar. ${e}`], saved: [(s) => `Saved · ${s}`, (s) => `Guardado · ${s}`],
  exported: ['Exported', 'Exportados'], show: ['Show', 'Mostrar'], showTip: ['Show in its folder', 'Mostrar en su carpeta'],
};
const pick = (i) => Object.fromEntries(Object.entries(ALL).map(([k, v]) => [k, v[i]]));
export const TEXTS = { en: pick(0), es: pick(1) };
