import {useDialogFocus} from "./useDialogFocus";
import { useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "./api";

export default function AttachmentPreview({
  name,
  contentType,
  load,
  onClose,
}: {
  name: string;
  contentType: string;
  load: () => Promise<Blob>;
  onClose: () => void;
}) {
  const dialog=useDialogFocus();
  const loadFile = useRef(load);
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      objectUrl = "";
    loadFile
      .current()
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((value) => {
        if (active) setError(apiErrorMessage(value));
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener("keydown", close, true);
    return () => document.removeEventListener("keydown", close, true);
  }, [onClose]);
  const download = () => {
    if (!url) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
  };
  return (
    <div className="attachment-preview-backdrop" onMouseDown={onClose}>
      <section
        ref={dialog} tabIndex={-1}
        className="attachment-preview"
        role="dialog"
        aria-modal="true"
        aria-labelledby="attachment-preview-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <span>Vista previa</span>
            <h2 id="attachment-preview-title">{name}</h2>
          </div>
          <button
            type="button"
            aria-label="Cerrar vista previa"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="attachment-preview-stage">
          {!url && !error && <p role="status">Preparando vista previa…</p>}
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {url && contentType === "application/pdf" && (
            <iframe src={url} title={`Vista previa de ${name}`} />
          )}{" "}
          {url && contentType.startsWith("image/") && (
            <img src={url} alt={`Vista previa de ${name}`} />
          )}
        </div>
        <footer>
          <span>
            {contentType === "application/pdf" ? "Documento PDF" : "Imagen"}
          </span>
          <div>
            <button type="button" disabled={!url} onClick={download}>
              Descargar
            </button>
            <button type="button" className="primary" onClick={onClose}>
              Cerrar
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
