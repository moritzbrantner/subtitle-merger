import type { SubtitleJobPhase } from './generation/types'

export const supportedLocales = ['en', 'de', 'es'] as const

export type Locale = (typeof supportedLocales)[number]

export type AppMessages = {
  monitorMode: string
  monitorAll: string
  monitorTrack: string
  monitorOff: string
  follow: string
  markIn: string
  markOut: string
  previousFrame: string
  nextFrame: string
  speed: string
  zoom: string
  fit: string
  noAudio: string
  badPosition: string

  transcriptionSettings: string
  model: string
  wordAlignment: string
  timeLeft: string
  tracks: string
  editTrack: string
  hideTrack: string
  showTrack: string
  singleTrack: string
  singleTrackHint: string
  alignmentHint: string
  speakerModel: string
  openSpeakerModel: string
  gatedSpeakerModel: string
  fileName: string
  fileNameHint: string
  exportSpeakerNames: string
  speakerCount: string
  diarizationHint: string
  addLanguage: string
  removeLanguage: string
  speakerIndex: string
  speaker: string
  renameSpeaker: string
  speakerHint: string
  title: string
  drop: string
  dropHelp: string
  browse: string
  byPath: string
  local: string
  mediaFirst: string
  mergeTool: string
  translationUnavailable: string
  speakerTokenHelp: string
  speakerTerms: string
  createToken: string
  hfToken: string
  unlockSpeakers: string
  unlocking: string
  tokenPrivacy: string
  speakersReady: string
  removeSpeakerModel: string
  oneFile: string
  replace: string
  addCue: string
  newTrack: string
  importText: string
  cueText: string
  startTime: string
  endTime: string
  deleteCue: string
  seek: string
  badTime: string
  transcribe: string
  translateHint: string
  emptyResult: string
  previous: string
  next: string
  playPause: string
  find: string
  noMatches: string
  repeatedLines: string
  repeatedLinesHelp: string
  showLines: string
  keepFirst: string
  keepAll: string
  manual: string
  mediaTime: string

  mainMenu: string
  file: string
  opening: string
  openVideo: string
  openVideoEyebrow: string
  openVideoHeading: string
  closeVideoDialog: string
  videoPathLabel: string
  videoPathHelp: string
  videoPathRequired: string
  loadVideo: string
  exportSubtitles: string
  language: string
  appearance: string
  appearanceSystem: string
  appearanceLight: string
  appearanceDark: string
  automaticSubtitles: string
  generateSubtitles: string
  generationDescription: string
  modelSetupNotice: string
  modelCacheOnlyNotice: string
  speakerUnavailable: string
  modelCache: string
  sourceLanguage: string
  noSourceLanguage: string
  translateTo: string
  noTranslation: string
  identifySpeakers: string
  starting: string
  preparingGeneration: string
  generationRunning: string
  referenceVideo: string
  playbackBlocked: string
  referenceVideoFailed: string
  videoDurationFailed: string
  videoLoadFailed: string
  emptyTracks: string
  sourceTrack: string
  translationTrack: string
  timelineLabel: string
  exportEyebrow: string
  exportHeading: string
  closeExportDialog: string
  track: string
  format: string
  noEditableTracks: string
  cancel: string
  export: string
  chooseTrack: string
  exportFailed: string
  jobPhases: Record<SubtitleJobPhase, string>
}

const messages: Record<Locale, AppMessages> = {
  en: {
    monitorMode: 'Preview subtitles',
    monitorAll: 'All tracks',
    monitorTrack: 'Selected track',
    monitorOff: 'Off',
    follow: 'Follow playhead',
    markIn: 'Set start at playhead',
    markOut: 'Set end at playhead',
    previousFrame: 'Step backward',
    nextFrame: 'Step forward',
    speed: 'Playback speed',
    zoom: 'Zoom',
    fit: 'Fit timeline',
    noAudio: 'No audio stream. Import subtitles or start manually.',
    badPosition: 'Enter a time within the media (hh:mm:ss.sss).',
    transcriptionSettings: 'Transcription settings',
    model: 'Model',
    wordAlignment: 'Word alignment',
    timeLeft: 'left',
    tracks: 'Subtitle tracks',
    editTrack: 'Edit',
    hideTrack: 'Hide',
    showTrack: 'Show',
    singleTrack: 'Edit one track at a time',
    singleTrackHint: 'Edit one track at a time. The other tracks are protected in the timeline.',
    alignmentHint: 'Moves each line to its spoken words. The first use downloads up to',
    speakerModel: 'Speaker model',
    openSpeakerModel: 'Works right away. The first use downloads about 33 MB.',
    gatedSpeakerModel: 'Needs a Hugging Face token once. Up to one hour of audio.',
    fileName: 'File name',
    exportSpeakerNames: 'Write speaker names in front of the text',
    fileNameHint: 'Keep it in the same folder as the video and players load it automatically.',
    speakerCount: 'Speaker count',
    diarizationHint: 'Diarization estimates voices. Review labels in the speaker index.',
    addLanguage: 'Add language',
    removeLanguage: 'Remove',
    speakerIndex: 'Speaker index',
    speaker: 'Speaker',
    renameSpeaker: 'Rename speaker',
    speakerHint: 'Assign a speaker on a cue. Rename here to update this track.',
    title: 'Subtitle Editor',
    drop: 'Drop audio or video here',
    dropHelp: 'Transcribe speech, translate it, or edit your own subtitles.',
    browse: 'Choose file',
    byPath: 'Open by path',
    local: 'Media stays on this device',
    mediaFirst: 'Open the audio or video first, then add its subtitle files.',
    mergeTool: 'Only have subtitle files? Merge them into one',
    translationUnavailable: 'More languages are available in desktop Chrome.',
    speakerTokenHelp:
      'Speakers are identified with pyannote. Accept its terms, then paste a Hugging Face token with read access.',
    speakerTerms: 'Accept terms',
    createToken: 'Create token',
    hfToken: 'Hugging Face token',
    unlockSpeakers: 'Unlock pyannote',
    unlocking: 'Downloading the speaker model…',
    tokenPrivacy:
      'The token is sent only to Hugging Face and is not saved. The model is kept in this browser.',
    speakersReady: 'pyannote is ready in this browser.',
    removeSpeakerModel: 'Remove model',
    oneFile: 'Choose one audio or video file.',
    replace: 'Replace this media and discard the current tracks?',
    addCue: 'Add cue',
    newTrack: 'Start manually',
    importText: 'Import subtitles',
    cueText: 'Subtitle text',
    startTime: 'Start time',
    endTime: 'End time',
    deleteCue: 'Delete cue',
    seek: 'Jump to cue',
    badTime: 'Use mm:ss.sss with the end after the start, inside the clip.',
    transcribe: 'Transcribe',
    translateHint: 'Choose the spoken language to enable translation.',
    emptyResult: 'No speech found. Check the audio or add cues manually.',
    previous: 'Previous cues',
    next: 'Next cues',
    playPause: 'Play or pause',
    find: 'Find subtitles',
    noMatches: 'No matching subtitles',
    repeatedLines: 'Repeated lines',
    repeatedLinesHelp: 'Whisper sometimes gets stuck and repeats a phrase. Keep the first, or keep all if it was really said again.',
    showLines: 'Show',
    keepFirst: 'Keep first',
    keepAll: 'Keep all',
    manual: 'Manual subtitles',
    mediaTime: 'Playback position',
    mainMenu: 'Main menu',
    file: 'File',
    opening: 'Opening…',
    openVideo: 'Open by path…',
    openVideoEyebrow: 'Open media',
    openVideoHeading: 'Load media by absolute path',
    closeVideoDialog: 'Close media dialog',
    videoPathLabel: 'Absolute media path',
    videoPathHelp:
      'Enter an absolute path on this machine so Subtitle Editor can discover nearby subtitle files.',
    videoPathRequired: 'Enter an absolute media path.',
    loadVideo: 'Load media',
    exportSubtitles: 'Export subtitles…',
    language: 'Language',
    appearance: 'Appearance',
    appearanceSystem: 'System',
    appearanceLight: 'Light',
    appearanceDark: 'Dark',
    automaticSubtitles: 'Automatic subtitles',
    generateSubtitles: 'Generate subtitles',
    generationDescription: 'Creates an editable source track and optional translated track.',
    modelSetupNotice: 'Missing AI models download automatically on first use.',
    modelCacheOnlyNotice:
      'Automatic AI model downloads are disabled. Subtitle generation uses only models already present in the model cache; missing models will cause generation to fail.',
    speakerUnavailable: 'Speaker identification is not included in this build.',
    modelCache: 'Model cache',
    sourceLanguage: 'Spoken language',
    noSourceLanguage: 'Not specified',
    translateTo: 'Translate to',
    noTranslation: 'No translation',
    identifySpeakers: 'Identify speakers',
    starting: 'Starting…',
    preparingGeneration: 'Preparing subtitle generation…',
    generationRunning: 'Subtitle generation is running…',
    referenceVideo: 'Reference video',
    playbackBlocked: 'Media playback was blocked. Interact with the timeline and try again.',
    referenceVideoFailed: 'Could not play this file.',
    videoDurationFailed: 'Could not read media duration.',
    videoLoadFailed: 'Could not load this media.',
    emptyTracks: 'No subtitle tracks yet.',
    sourceTrack: 'Subtitles',
    translationTrack: 'Translation',
    timelineLabel: 'Subtitle timeline editor',
    exportEyebrow: 'Export subtitles',
    exportHeading: 'Save the current edited track',
    closeExportDialog: 'Close export dialog',
    track: 'Track',
    format: 'Format',
    noEditableTracks:
      'No editable subtitle tracks are available yet. Load or generate subtitles first.',
    cancel: 'Cancel',
    export: 'Export',
    chooseTrack: 'Choose an editable subtitle track to export.',
    exportFailed: 'Could not export subtitles.',
    jobPhases: {
      queued: 'Queued',
      checkingModels: 'Checking cached models',
      downloadingModels: 'Downloading required models',
      loadingModels: 'Loading models',
      decoding: 'Decoding media',
      detectingSpeech: 'Detecting speech',
      transcribing: 'Transcribing',
      aligning: 'Aligning',
      diarizing: 'Identifying speakers',
      translating: 'Translating',
      writingOutput: 'Writing output',
      completed: 'Completed',
      cancelled: 'Cancelled',
      failed: 'Failed',
    },
  },
  de: {
    monitorMode: 'Untertitelvorschau',
    monitorAll: 'Alle Spuren',
    monitorTrack: 'Aktive Spur',
    monitorOff: 'Aus',
    follow: 'Abspielposition folgen',
    markIn: 'Start an Abspielposition setzen',
    markOut: 'Ende an Abspielposition setzen',
    previousFrame: 'Schritt zurück',
    nextFrame: 'Schritt vor',
    speed: 'Geschwindigkeit',
    zoom: 'Zoom',
    fit: 'Zeitleiste einpassen',
    noAudio: 'Keine Tonspur. Importiere Untertitel oder beginne manuell.',
    badPosition: 'Gib eine Position im Medium ein (hh:mm:ss.sss).',
    transcriptionSettings: 'Transkription',
    model: 'Modell',
    wordAlignment: 'Wortausrichtung',
    timeLeft: 'übrig',
    tracks: 'Untertitelspuren',
    editTrack: 'Bearbeiten',
    hideTrack: 'Ausblenden',
    showTrack: 'Einblenden',
    singleTrack: 'Nur eine Spur bearbeiten',
    singleTrackHint: 'Nur eine Spur bearbeiten. Die anderen sind in der Zeitleiste geschützt.',
    alignmentHint: 'Setzt jede Zeile genau auf ihre Wörter. Der erste Einsatz lädt bis zu',
    speakerModel: 'Sprechermodell',
    openSpeakerModel: 'Sofort nutzbar. Der erste Einsatz lädt etwa 33 MB.',
    gatedSpeakerModel: 'Braucht einmalig ein Hugging-Face-Token. Bis zu eine Stunde Ton.',
    fileName: 'Dateiname',
    exportSpeakerNames: 'Sprechernamen vor den Text schreiben',
    fileNameHint: 'Im selben Ordner wie das Video laden Player die Datei automatisch.',
    speakerCount: 'Sprecherzahl',
    diarizationHint:
      'Die Sprechererkennung ist eine Schätzung. Prüfe die Namen im Sprecherverzeichnis.',
    addLanguage: 'Sprache hinzufügen',
    removeLanguage: 'Entfernen',
    speakerIndex: 'Sprecherverzeichnis',
    speaker: 'Sprecher',
    renameSpeaker: 'Sprecher umbenennen',
    speakerHint: 'Ordne Untertiteln Sprecher zu. Änderungen hier gelten für die gesamte Spur.',
    title: 'Untertitel-Editor',
    drop: 'Audio oder Video hier ablegen',
    dropHelp: 'Sprache transkribieren, übersetzen oder eigene Untertitel bearbeiten.',
    browse: 'Datei auswählen',
    byPath: 'Pfad öffnen',
    local: 'Medien bleiben auf diesem Gerät',
    mediaFirst: 'Öffne zuerst die Audio- oder Videodatei und füge dann die Untertitel hinzu.',
    mergeTool: 'Nur Untertiteldateien? Zu einer Datei zusammenführen',
    translationUnavailable: 'Weitere Sprachen gibt es in Chrome für Desktop.',
    speakerTokenHelp:
      'Sprecher werden mit pyannote erkannt. Stimme den Bedingungen zu und füge dann ein Hugging-Face-Token mit Leserechten ein.',
    speakerTerms: 'Bedingungen zustimmen',
    createToken: 'Token erstellen',
    hfToken: 'Hugging-Face-Token',
    unlockSpeakers: 'pyannote freischalten',
    unlocking: 'Sprechermodell wird heruntergeladen…',
    tokenPrivacy:
      'Das Token geht nur an Hugging Face und wird nicht gespeichert. Das Modell bleibt in diesem Browser.',
    speakersReady: 'pyannote ist in diesem Browser bereit.',
    removeSpeakerModel: 'Modell entfernen',
    oneFile: 'Wähle eine Audio- oder Videodatei.',
    replace: 'Medium ersetzen und aktuelle Spuren verwerfen?',
    addCue: 'Untertitel hinzufügen',
    newTrack: 'Manuell beginnen',
    importText: 'Untertitel importieren',
    cueText: 'Untertiteltext',
    startTime: 'Startzeit',
    endTime: 'Endzeit',
    deleteCue: 'Untertitel löschen',
    seek: 'Zum Untertitel springen',
    badTime: 'Nutze mm:ss.sss mit Ende nach dem Start, innerhalb des Clips.',
    transcribe: 'Transkribieren',
    translateHint: 'Wähle zum Übersetzen die gesprochene Sprache.',
    emptyResult: 'Keine Sprache erkannt. Prüfe den Ton oder füge Untertitel manuell hinzu.',
    previous: 'Vorherige Untertitel',
    next: 'Nächste Untertitel',
    playPause: 'Abspielen oder pausieren',
    find: 'Untertitel suchen',
    noMatches: 'Keine Treffer',
    repeatedLines: 'Wiederholte Zeilen',
    repeatedLinesHelp: 'Whisper bleibt manchmal hängen und wiederholt einen Satz. Behalte den ersten oder alle, falls er wirklich mehrmals vorkommt.',
    showLines: 'Zeigen',
    keepFirst: 'Erste behalten',
    keepAll: 'Alle behalten',
    manual: 'Manuelle Untertitel',
    mediaTime: 'Wiedergabeposition',
    mainMenu: 'Hauptmenü',
    file: 'Datei',
    opening: 'Wird geöffnet…',
    openVideo: 'Über Pfad öffnen…',
    openVideoEyebrow: 'Medium öffnen',
    openVideoHeading: 'Medium über absoluten Pfad laden',
    closeVideoDialog: 'Mediendialog schließen',
    videoPathLabel: 'Absoluter Dateipfad',
    videoPathHelp:
      'Gib einen absoluten Pfad auf diesem Rechner ein, damit Subtitle Editor benachbarte Untertiteldateien finden kann.',
    videoPathRequired: 'Gib einen absoluten Dateipfad ein.',
    loadVideo: 'Medium laden',
    exportSubtitles: 'Untertitel exportieren…',
    language: 'Sprache',
    appearance: 'Darstellung',
    appearanceSystem: 'System',
    appearanceLight: 'Hell',
    appearanceDark: 'Dunkel',
    automaticSubtitles: 'Automatische Untertitel',
    generateSubtitles: 'Untertitel erzeugen',
    generationDescription: 'Erstellt eine bearbeitbare Quellspur und optional eine übersetzte Spur.',
    modelSetupNotice: 'Fehlende Modelle werden bei der ersten Nutzung heruntergeladen.',
    modelCacheOnlyNotice:
      'Automatische Downloads von KI-Modellen sind deaktiviert. Die Untertitelerzeugung verwendet nur Modelle, die bereits im Modell-Cache vorhanden sind; fehlende Modelle führen zu einem Fehler.',
    speakerUnavailable: 'Sprechererkennung ist in dieser Version nicht enthalten.',
    modelCache: 'Modell-Cache',
    sourceLanguage: 'Gesprochene Sprache',
    noSourceLanguage: 'Nicht angegeben',
    translateTo: 'Übersetzen nach',
    noTranslation: 'Keine Übersetzung',
    identifySpeakers: 'Sprecher erkennen',
    starting: 'Wird gestartet…',
    preparingGeneration: 'Untertitelerzeugung wird vorbereitet…',
    generationRunning: 'Untertitelerzeugung läuft…',
    referenceVideo: 'Medium',
    playbackBlocked:
      'Die Wiedergabe wurde blockiert. Interagiere mit der Zeitleiste und versuche es erneut.',
    referenceVideoFailed: 'Das Medium konnte nicht wiedergegeben werden.',
    videoDurationFailed: 'Die Mediendauer konnte nicht gelesen werden.',
    videoLoadFailed: 'Dieses Medium konnte nicht geladen werden.',
    emptyTracks:
      'Noch keine Untertitelspuren. Erzeuge Untertitel, um bearbeitbare Spuren hinzuzufügen.',
    sourceTrack: 'Untertitel',
    translationTrack: 'Übersetzung',
    timelineLabel: 'Untertitel-Zeitleisteneditor',
    exportEyebrow: 'Untertitel exportieren',
    exportHeading: 'Aktuell bearbeitete Spur speichern',
    closeExportDialog: 'Exportdialog schließen',
    track: 'Spur',
    format: 'Format',
    noEditableTracks:
      'Es sind noch keine bearbeitbaren Untertitelspuren verfügbar. Lade oder erzeuge zuerst Untertitel.',
    cancel: 'Abbrechen',
    export: 'Exportieren',
    chooseTrack: 'Wähle eine bearbeitbare Untertitelspur zum Exportieren.',
    exportFailed: 'Untertitel konnten nicht exportiert werden.',
    jobPhases: {
      queued: 'Eingereiht',
      checkingModels: 'Vorhandene Modelle werden geprüft',
      downloadingModels: 'Benötigte Modelle werden heruntergeladen',
      loadingModels: 'Modelle werden geladen',
      decoding: 'Medien werden dekodiert',
      detectingSpeech: 'Sprache wird erkannt',
      transcribing: 'Transkription läuft',
      aligning: 'Ausrichtung läuft',
      diarizing: 'Sprecher werden erkannt',
      translating: 'Übersetzung läuft',
      writingOutput: 'Ausgabe wird geschrieben',
      completed: 'Abgeschlossen',
      cancelled: 'Abgebrochen',
      failed: 'Fehlgeschlagen',
    },
  },
  es: {
    monitorMode: 'Vista previa de subtítulos',
    monitorAll: 'Todas las pistas',
    monitorTrack: 'Pista activa',
    monitorOff: 'Ocultar',
    follow: 'Seguir el cabezal',
    markIn: 'Fijar inicio en el cabezal',
    markOut: 'Fijar fin en el cabezal',
    previousFrame: 'Retroceder',
    nextFrame: 'Avanzar',
    speed: 'Velocidad',
    zoom: 'Zoom',
    fit: 'Ajustar línea de tiempo',
    noAudio: 'Sin audio. Importa subtítulos o empieza a mano.',
    badPosition: 'Introduce una posición válida (hh:mm:ss.sss).',
    transcriptionSettings: 'Ajustes de transcripción',
    model: 'Modelo',
    wordAlignment: 'Alineación de palabras',
    timeLeft: 'restantes',
    tracks: 'Pistas de subtítulos',
    editTrack: 'Editar',
    hideTrack: 'Ocultar',
    showTrack: 'Mostrar',
    singleTrack: 'Editar una sola pista',
    singleTrackHint: 'Editar una sola pista. Las demás quedan protegidas en la línea de tiempo.',
    alignmentHint: 'Ajusta cada línea a sus palabras. El primer uso descarga hasta',
    speakerModel: 'Modelo de hablantes',
    openSpeakerModel: 'Listo para usar. El primer uso descarga unos 33 MB.',
    gatedSpeakerModel: 'Requiere una vez un token de Hugging Face. Hasta una hora de audio.',
    fileName: 'Nombre del archivo',
    exportSpeakerNames: 'Escribir el nombre de quien habla delante del texto',
    fileNameHint: 'En la misma carpeta que el vídeo, los reproductores lo cargan solos.',
    speakerCount: 'N.º de hablantes',
    diarizationHint: 'La detección de voces es aproximada. Revisa las etiquetas en el índice.',
    addLanguage: 'Añadir idioma',
    removeLanguage: 'Eliminar',
    speakerIndex: 'Índice de hablantes',
    speaker: 'Hablante',
    renameSpeaker: 'Renombrar hablante',
    speakerHint: 'Asigna un hablante a cada subtítulo. Los cambios aquí afectan a toda la pista.',
    title: 'Editor de subtítulos',
    drop: 'Suelta un audio o vídeo aquí',
    dropHelp: 'Transcribe, traduce o edita tus propios subtítulos.',
    browse: 'Elegir archivo',
    byPath: 'Abrir por ruta',
    local: 'Los archivos permanecen en este dispositivo',
    mediaFirst: 'Abre primero el audio o vídeo y añade después los subtítulos.',
    mergeTool: '¿Solo tienes subtítulos? Combínalos en un archivo',
    translationUnavailable: 'Hay más idiomas disponibles en Chrome para ordenador.',
    speakerTokenHelp:
      'Los hablantes se identifican con pyannote. Acepta sus condiciones y pega un token de Hugging Face con permiso de lectura.',
    speakerTerms: 'Aceptar condiciones',
    createToken: 'Crear token',
    hfToken: 'Token de Hugging Face',
    unlockSpeakers: 'Desbloquear pyannote',
    unlocking: 'Descargando el modelo de hablantes…',
    tokenPrivacy:
      'El token solo se envía a Hugging Face y no se guarda. El modelo se queda en este navegador.',
    speakersReady: 'pyannote está listo en este navegador.',
    removeSpeakerModel: 'Eliminar modelo',
    oneFile: 'Elige un archivo de audio o vídeo.',
    replace: '¿Reemplazar el archivo y descartar las pistas actuales?',
    addCue: 'Añadir subtítulo',
    newTrack: 'Empezar a mano',
    importText: 'Importar subtítulos',
    cueText: 'Texto del subtítulo',
    startTime: 'Inicio',
    endTime: 'Fin',
    deleteCue: 'Eliminar subtítulo',
    seek: 'Ir al subtítulo',
    badTime: 'Usa mm:ss.sss con el final después del inicio y dentro del clip.',
    transcribe: 'Transcribir',
    translateHint: 'Elige el idioma hablado para activar la traducción.',
    emptyResult: 'No se detectó voz. Comprueba el audio o añade subtítulos a mano.',
    previous: 'Subtítulos anteriores',
    next: 'Subtítulos siguientes',
    playPause: 'Reproducir o pausar',
    find: 'Buscar subtítulos',
    noMatches: 'Sin resultados',
    repeatedLines: 'Líneas repetidas',
    repeatedLinesHelp: 'Whisper a veces se atasca y repite una frase. Conserva la primera o todas si se repiten de verdad.',
    showLines: 'Mostrar',
    keepFirst: 'Conservar la primera',
    keepAll: 'Conservar todas',
    manual: 'Subtítulos manuales',
    mediaTime: 'Posición de reproducción',
    mainMenu: 'Menú principal',
    file: 'Archivo',
    opening: 'Abriendo…',
    openVideo: 'Abrir por ruta…',
    openVideoEyebrow: 'Abrir archivo',
    openVideoHeading: 'Cargar un archivo por ruta absoluta',
    closeVideoDialog: 'Cerrar diálogo de archivo',
    videoPathLabel: 'Ruta absoluta del archivo',
    videoPathHelp:
      'Introduce una ruta absoluta en este equipo para que Subtitle Editor pueda encontrar archivos de subtítulos cercanos.',
    videoPathRequired: 'Introduce una ruta absoluta del archivo.',
    loadVideo: 'Cargar archivo',
    exportSubtitles: 'Exportar subtítulos…',
    language: 'Idioma',
    appearance: 'Apariencia',
    appearanceSystem: 'Sistema',
    appearanceLight: 'Claro',
    appearanceDark: 'Oscuro',
    automaticSubtitles: 'Subtítulos automáticos',
    generateSubtitles: 'Generar subtítulos',
    generationDescription: 'Crea una pista fuente editable y una pista traducida opcional.',
    modelSetupNotice: 'Los modelos se descargan automáticamente la primera vez.',
    modelCacheOnlyNotice:
      'Las descargas automáticas de modelos de IA están desactivadas. La generación de subtítulos usa solo los modelos que ya están en la caché; si falta un modelo, la generación fallará.',
    speakerUnavailable: 'La identificación de hablantes no está incluida en esta versión.',
    modelCache: 'Caché de modelos',
    sourceLanguage: 'Idioma hablado',
    noSourceLanguage: 'Sin especificar',
    translateTo: 'Traducir a',
    noTranslation: 'Sin traducción',
    identifySpeakers: 'Identificar hablantes',
    starting: 'Iniciando…',
    preparingGeneration: 'Preparando la generación de subtítulos…',
    generationRunning: 'La generación de subtítulos está en curso…',
    referenceVideo: 'Vídeo de referencia',
    playbackBlocked:
      'La reproducción del archivo fue bloqueada. Interactúa con la línea de tiempo e inténtalo de nuevo.',
    referenceVideoFailed: 'No se pudo reproducir el archivo.',
    videoDurationFailed: 'No se pudo leer la duración del archivo.',
    videoLoadFailed: 'No se pudo cargar este archivo.',
    emptyTracks: 'Aún no hay pistas de subtítulos. Genera subtítulos para añadir pistas editables.',
    sourceTrack: 'Subtítulos',
    translationTrack: 'Traducción',
    timelineLabel: 'Editor de línea de tiempo de subtítulos',
    exportEyebrow: 'Exportar subtítulos',
    exportHeading: 'Guardar la pista editada actual',
    closeExportDialog: 'Cerrar diálogo de exportación',
    track: 'Pista',
    format: 'Formato',
    noEditableTracks: 'Aún no hay pistas de subtítulos editables. Carga o genera subtítulos primero.',
    cancel: 'Cancelar',
    export: 'Exportar',
    chooseTrack: 'Elige una pista de subtítulos editable para exportar.',
    exportFailed: 'No se pudieron exportar los subtítulos.',
    jobPhases: {
      queued: 'En cola',
      checkingModels: 'Comprobando modelos guardados',
      downloadingModels: 'Descargando modelos necesarios',
      loadingModels: 'Cargando modelos',
      decoding: 'Decodificando medios',
      detectingSpeech: 'Detectando voz',
      transcribing: 'Transcribiendo',
      aligning: 'Alineando',
      diarizing: 'Identificando hablantes',
      translating: 'Traduciendo',
      writingOutput: 'Escribiendo salida',
      completed: 'Completado',
      cancelled: 'Cancelado',
      failed: 'Fallido',
    },
  },
}

export function normalizeLocale(value?: string | null): Locale {
  const candidate = value?.toLowerCase().split('-')[0]
  return supportedLocales.includes(candidate as Locale) ? (candidate as Locale) : 'en'
}

export function getPreferredLocale(): Locale {
  if (typeof window === 'undefined') {
    return 'en'
  }
  const stored = window.localStorage.getItem('subtitle-merger.locale')
  if (stored) {
    return normalizeLocale(stored)
  }
  return normalizeLocale(window.navigator.languages?.[0] ?? window.navigator.language)
}

export function persistLocale(locale: Locale): void {
  if (typeof window === 'undefined') {
    return
  }
  window.localStorage.setItem('subtitle-merger.locale', locale)
  window.document.documentElement.lang = locale
}

export function getMessages(locale: Locale): AppMessages {
  return messages[locale]
}

export function formatLanguageName(locale: Locale, languageCode: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(languageCode) ?? languageCode
  } catch {
    return languageCode
  }
}
