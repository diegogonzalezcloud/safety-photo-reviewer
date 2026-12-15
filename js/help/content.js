// Guía de uso y «Acerca de», por idioma.
const author = '<b>Diego González Pascual</b><br><a href="https://www.linkedin.com/in/diegogonzalezpascual/" target="_blank" rel="noopener">LinkedIn</a>';
const yolo = '<a href="https://github.com/ultralytics/ultralytics" target="_blank" rel="noopener">YOLO11s</a> (Ultralytics, COCO)';

export const CONTENT = {
  es: {
    guide: `
<h3>Empezar</h3>
<ol><li>Pulsa «Elegir fotos o vídeos» o suelta los archivos en la página.</li>
<li>Abre la revisión de cada archivo y marca solo las faltas ciertas.</li>
<li>Rellena los datos del informe y pulsa «Crear PDF».</li></ol>
<p>La primera vez se descargan unos 80 MB de modelos. Después quedan guardados en el navegador. Los resultados no se guardan: crea el PDF antes de cerrar o recargar la página.</p>
<h3>Leer los resultados</h3>
<ul><li><b>Cumple</b>: se ve el EPI. <b>No cumple</b>: la app propone una falta. <b>No verificable</b>: no se ve lo bastante bien para opinar.</li>
<li>El asterisco (*) indica un resultado deducido, por ejemplo porque no se ve ninguna prenda de alta visibilidad. Revísalo con más cuidado.</li>
<li>En los vídeos, una persona de menos de 150 píxeles de alto sale como no verificable. Graba más cerca o con zoom.</li>
<li>El chaleco se detecta mejor que el casco: muchas cabezas descubiertas quedan como no verificables.</li></ul>
<h3>Revisar</h3>
<ul><li>Las personas no verificables se pueden confirmar a mano.</li>
<li>Por defecto hay un issue por archivo. Puedes cambiarlo a uno por persona.</li>
<li>Cada issue puede llevar estado, responsable, fecha límite y notas. Si dejas vacíos el responsable o la fecha, se usan los del informe.</li>
<li>«Aceptar todas las propuestas» las confirma sin revisarlas. El PDF lo indica.</li>
<li>«Quitar» saca un archivo del informe.</li></ul>
<h3>El informe</h3>
<p>El PDF tiene una página por issue, con su captura, y al final el resumen: resultado, una fila por archivo, la lista de issues y un cierre para firmar. Sale en el idioma de la app. Solo admite el alfabeto latino: los demás caracteres salen como «?».</p>
<p>Solo cuentan las faltas confirmadas. El resultado es «No cumple» si hay alguna, «Cumple» si todas las personas cumplen y «No verificable» en los demás casos.</p>`,
    about: v => `
<p><b>Safety Photo Reviewer ${v}</b> detecta personas sin casco o sin chaleco en fotos y vídeos de obra y crea un informe en PDF.</p>
<p>Desarrollado por ${author}</p>
<h3>Aviso</h3>
<p>Es un proyecto personal de demostración. Se entrega tal cual («as is»), sin garantías. Toda la responsabilidad de su uso recae en el usuario. El análisis se equivoca y no sustituye la revisión de un técnico de seguridad.</p>
<h3>Privacidad</h3>
<p>Las fotos, los vídeos y el informe no salen de este navegador. La página no puede enviar datos a ninguna otra web. Si salen personas reconocibles, informa y trata esas imágenes según la normativa que te aplique.</p>
<h3>Licencias</h3>
<p>La app se publica con licencia AGPL-3.0. Su código es el que sirve esta misma página, sin compilar ni ofuscar. Usa ${yolo} y SafetyVision YOLOv8s v2, ambos AGPL-3.0, y ONNX Runtime Web y jsPDF, ambos MIT.</p>`,
  },
  en: {
    guide: `
<h3>Getting started</h3>
<ol><li>Click “Choose photos or videos” or drop the files on the page.</li>
<li>Open the review of each file and tick only the real violations.</li>
<li>Fill in the report details and click “Create PDF”.</li></ol>
<p>The first time, about 80 MB of models are downloaded. They are then kept in the browser. Results are not saved: create the PDF before closing or reloading the page.</p>
<h3>Reading the results</h3>
<ul><li><b>Compliant</b>: the PPE is visible. <b>Non-compliant</b>: the app proposes a violation. <b>Not verifiable</b>: the person is not visible enough to tell.</li>
<li>An asterisk (*) marks a deduced result, for example because no high-visibility clothing can be seen. Check it more carefully.</li>
<li>In videos, anyone less than 150 pixels tall is shown as not verifiable. Record from closer or zoom in.</li>
<li>Vests are detected better than hard hats: many bare heads end up as not verifiable.</li></ul>
<h3>Reviewing</h3>
<ul><li>People who are not verifiable can be confirmed by hand.</li>
<li>By default there is one issue per file. You can change it to one per person.</li>
<li>Each issue can have a status, assignee, due date and notes. If you leave the assignee or the date empty, those of the report are used.</li>
<li>“Accept all proposals” confirms them without review. The PDF says so.</li>
<li>“Remove” takes a file out of the report.</li></ul>
<h3>The report</h3>
<p>The PDF has one page per issue, with its capture, and a summary at the end: result, one row per file, the list of issues and a closing section to sign. It is created in the language of the app. It only supports the Latin alphabet: other characters appear as “?”.</p>
<p>Only confirmed violations count. The result is “Non-compliant” if there are any, “Compliant” if everyone complies, and “Not verifiable” otherwise.</p>`,
    about: v => `
<p><b>Safety Photo Reviewer ${v}</b> detects people without a hard hat or hi-vis vest in construction site photos and videos, and creates a PDF report.</p>
<p>Developed by ${author}</p>
<h3>Disclaimer</h3>
<p>This is a personal demo project. It is provided as is, without warranties. All responsibility for its use lies with the user. The analysis makes mistakes and does not replace a review by a safety professional.</p>
<h3>Privacy</h3>
<p>Photos, videos and the report never leave this browser. The page cannot send data to any other website. If people can be recognised, inform them and handle the images according to the rules that apply to you.</p>
<h3>Licences</h3>
<p>The app is published under the AGPL-3.0 licence. Its source code is what this page serves, not compiled or obfuscated. It uses ${yolo} and SafetyVision YOLOv8s v2, both AGPL-3.0, and ONNX Runtime Web and jsPDF, both MIT.</p>`,
  },
  it: {
    guide: `
<h3>Per iniziare</h3>
<ol><li>Premi «Scegli foto o video» oppure trascina i file nella pagina.</li>
<li>Apri la revisione di ogni file e seleziona solo le violazioni reali.</li>
<li>Compila i dati del rapporto e premi «Crea PDF».</li></ol>
<p>La prima volta vengono scaricati circa 80 MB di modelli. Poi restano salvati nel browser. I risultati non vengono salvati: crea il PDF prima di chiudere o ricaricare la pagina.</p>
<h3>Leggere i risultati</h3>
<ul><li><b>Conforme</b>: il DPI è visibile. <b>Non conforme</b>: l'app propone una violazione. <b>Non verificabile</b>: la persona non si vede abbastanza bene.</li>
<li>L'asterisco (*) indica un risultato dedotto, per esempio perché non si vede nessun indumento ad alta visibilità. Controllalo con più attenzione.</li>
<li>Nei video, una persona alta meno di 150 pixel risulta non verificabile. Riprendi più da vicino o con lo zoom.</li>
<li>Il gilet si rileva meglio del casco: molte teste scoperte risultano non verificabili.</li></ul>
<h3>Rivedere</h3>
<ul><li>Le persone non verificabili si possono confermare a mano.</li>
<li>Per impostazione predefinita c'è una issue per file. Puoi passare a una per persona.</li>
<li>Ogni issue può avere stato, assegnatario, scadenza e note. Se lasci vuoti l'assegnatario o la scadenza, si usano quelli del rapporto.</li>
<li>«Accetta tutte le proposte» le conferma senza rivederle. Il PDF lo indica.</li>
<li>«Rimuovi» toglie un file dal rapporto.</li></ul>
<h3>Il rapporto</h3>
<p>Il PDF ha una pagina per issue, con la sua cattura, e alla fine il riepilogo: esito, una riga per file, l'elenco delle issue e una chiusura da firmare. Viene creato nella lingua dell'app. Supporta solo l'alfabeto latino: gli altri caratteri appaiono come «?».</p>
<p>Contano solo le violazioni confermate. L'esito è «Non conforme» se ce n'è almeno una, «Conforme» se tutte le persone sono conformi e «Non verificabile» negli altri casi.</p>`,
    about: v => `
<p><b>Safety Photo Reviewer ${v}</b> rileva persone senza casco o senza gilet in foto e video di cantiere e crea un rapporto in PDF.</p>
<p>Sviluppato da ${author}</p>
<h3>Avvertenza</h3>
<p>È un progetto personale dimostrativo. Viene fornito così com'è («as is»), senza garanzie. Tutta la responsabilità dell'uso ricade sull'utente. L'analisi commette errori e non sostituisce la verifica di un tecnico della sicurezza.</p>
<h3>Privacy</h3>
<p>Foto, video e rapporto non escono da questo browser. La pagina non può inviare dati a nessun altro sito. Se le persone sono riconoscibili, informale e tratta le immagini secondo le norme applicabili.</p>
<h3>Licenze</h3>
<p>L'app è pubblicata con licenza AGPL-3.0. Il codice sorgente è quello servito da questa pagina, non compilato né offuscato. Usa ${yolo} e SafetyVision YOLOv8s v2, entrambi AGPL-3.0, e ONNX Runtime Web e jsPDF, entrambi MIT.</p>`,
  },
};
