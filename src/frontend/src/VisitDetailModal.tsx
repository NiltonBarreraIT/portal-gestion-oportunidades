import { DateTime24 } from "./Time24";
import {useDialogFocus} from "./useDialogFocus";
import {suggestedFields,quoteState,quoteLabel,followUpUtc,chileInput} from "./commercialFlow";
import "./CommercialFlow.css";
import { guide, visitState } from "./visitGuide";
import { groupPlanActions } from "./visitPlanActions";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ApiError,
  apiErrorMessage,
  directoryApi,
  opportunityApi,
  visitApi,
} from "./api";
import type {
  DirectoryUser,
  Opportunity,
  VisitDetail,
  VisitReportInput,
  VisitTaskDetail,
} from "./api";
import VisitClosurePanel from "./VisitClosurePanel";
import OpportunityDetail from "./OpportunityDetail";
import AttachmentPreview from "./AttachmentPreview";
import { canPreviewAttachment } from "./attachmentPreviewSupport";
import { downloadVisitReport } from "./visitReportPdf";
import { prepareVisitReport } from "./visitReportExport";
import { optimizeUploadImage } from "./imageOptimization";

const dateTime = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  hourCycle: "h23",
  timeStyle: "short",
  timeZone: "America/Santiago",
});
const defaultFollowUp=()=>chileInput(new Date(Date.now()+86400000).toISOString());
const originLabel: Record<string, string> = {
  0: "Acciones del vendedor",
  1: "Acciones de aprobación",
  2: "Acciones del Directorio",
  3: "Detectadas en terreno",
  Seller: "Acciones del vendedor",
  Manager: "Acciones de aprobación",
  Board: "Acciones del Directorio",
  Field: "Detectadas en terreno",
};
const taskStatus: Record<string, string> = {
  0: "Pending",
  1: "InProgress",
  2: "Completed",
  Pending: "Pending",
  InProgress: "InProgress",
  Completed: "Completed",
  Rescheduled:"Reprogramada",Replaced:"Reemplazada",ClosedUnfulfilled:"Cerrada sin cumplir",Cancelled:"Anulada",
};
const taskOptions = [
  ["Pending", "Pendiente"],
  ["InProgress", "En progreso"],
  ["Completed", "Completada"],
] as const;

function actionState(task: VisitTaskDetail) {
  const status = taskStatus[String(task.status)] || String(task.status);
  return taskOptions.find(([value]) => value === status)?.[1] || status;
}

function sharedActionDetails(tasks: VisitTaskDetail[], editable: boolean) {
  const first = tasks[0];
  const shared = tasks.length > 1;
  return {
    assignee: shared && tasks.every(task => task.assignee?.id === first.assignee?.id && task.assignee?.displayName === first.assignee?.displayName),
    due: shared && tasks.every(task => task.dueAt === first.dueAt),
    status: !editable && shared && tasks.every(task => actionState(task) === actionState(first)),
  };
}

function Accordion({
  id,
  title,
  count,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className={`visit-accordion${open ? " is-open" : ""}`}>
      <button
        type="button"
        className="visit-accordion-trigger"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={onToggle}
      >
        <span>
          {title}
          {count !== undefined && <small>{count}</small>}
        </span>
        <span className="accordion-chevron" aria-hidden="true">
          ⌄
        </span>
      </button>
      {open && (
        <div id={`${id}-panel`} className="visit-accordion-panel">
          {children}
        </div>
      )}
    </section>
  );
}

export default function VisitDetailModal({
  visitId,
  taskId,
  focusReport,
  startClosure=false,
  readOnlyCommercial=false,
  onCommercialChange,
  onEditPlanning,
  onClose,
}: {
  visitId: number;
  taskId?: number;
  focusReport?: boolean;
  startClosure?:boolean;
  readOnlyCommercial?:boolean;
  onCommercialChange?:()=>void;
  onEditPlanning?: (detail: VisitDetail) => void;
  onClose: () => void;
}) {
  const dialog=useDialogFocus();
  const [detailRetry,setDetailRetry]=useState(0);
  const emptyReport: VisitReportInput = {
    summary: "",
    activitiesPerformed: "",
    needs: "",
    agreements: "",
    nextSteps: "",
    observations: "",
  };
  const [detail, setDetail] = useState<VisitDetail | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [closureOpen, setClosureOpen] = useState(false);
  const creating=useRef(false);
  const closureDirty=useRef(false);
  const closureBusy=useRef(false);
  const leaveClosure=()=>{
    if(closureBusy.current)return;
    if(closureDirty.current&&!window.confirm("¿Descartar los cambios del cierre y volver al detalle?"))return;
    closureDirty.current=false;
    setClosureOpen(false);
  };
  const exitDetail=()=>{if(!creating.current){if(closureOpen)leaveClosure();else onClose()}};
  const [taskComments, setTaskComments] = useState<Record<number, string>>({}),
    [generalComment, setGeneralComment] = useState(""),
    [boardTask, setBoardTask] = useState(""),
    [busy, setBusy] = useState("");
  const [cancelOpen,setCancelOpen]=useState(false),
    [cancelReason,setCancelReason]=useState("");
  const [reschedule,setReschedule]=useState<{start:string;end:string}|null>(null);
  const [report, setReport] = useState<VisitReportInput>(emptyReport),
    [fieldTask, setFieldTask] = useState(""),
    [attachmentFiles, setAttachmentFiles] = useState<File[]>([]),
    [attachmentDescription, setAttachmentDescription] = useState("");
  const [directory, setDirectory] = useState<DirectoryUser[]>([]),
    [attendeeChoice, setAttendeeChoice] = useState(0);
  const [previewAttachment, setPreviewAttachment] = useState<
    VisitDetail["attachments"][number] | null
  >(null);
  const [links,setLinks]=useState<"loading"|"ready"|"failed">("loading");
  const [linkRetry,setLinkRetry]=useState(0);
  const creationKey=useRef<string | null>(null);

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]),
    [opportunityOpen, setOpportunityOpen] = useState(false),
    [opportunityDetailId, setOpportunityDetailId] = useState<number | null>(
      null,
    ),
    [opportunity, setOpportunity] = useState({
      title: "",
      description: "",
      estimatedAmount: "",
      priority: 1,
      estimatedCloseDate: "",
      nextAction: "Contactar al cliente para acordar el próximo paso",
      followUpAt: defaultFollowUp(),
      attachmentIds: [] as number[],
      assignmentIds: [] as number[],
    });
  const [sections, setSections] = useState({
    info: true,
    attendees: false,
    report: true,
    attachments: true,
    tasks: true,
    comments: false,
    history: false,
  });
  const closeButton = useRef<HTMLButtonElement>(null),
    attachmentInput = useRef<HTMLInputElement>(null),
    keys = useRef<Record<string, string>>({}),
    keySequence = useRef(0);
  const toggle = (section: keyof typeof sections) =>
    setSections((current) => ({ ...current, [section]: !current[section] }));
  const newKey = (operation: string) =>
    (keys.current[operation] ??=
      globalThis.crypto?.randomUUID?.() ||
      `visit-${visitId}-${++keySequence.current}`);
  useEffect(() => {
    const controller = new AbortController();
    visitApi
      .getDetail(visitId, controller.signal)
      .then((value) => {
        setDetail({ ...value, attendees: value.attendees ?? [] });
        if(startClosure && value.capabilities.canClose) setClosureOpen(true);
        if (value.report)
          setReport({
            summary: value.report.summary,
            activitiesPerformed: value.report.activitiesPerformed,
            needs: value.report.needs,
            agreements: value.report.agreements,
            nextSteps: value.report.nextSteps,
            observations: value.report.observations,
          });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [visitId,startClosure,detailRetry]);
  useEffect(()=>{
    if(!detail||![4,5,"Approved","InPreparation"].includes(detail.status))return
    const delay=new Date(detail.startsAt).getTime()-Date.now()+250
    if(delay<=0||delay>2147483000)return
    const timer=window.setTimeout(()=>{visitApi.getDetail(visitId).then(value=>setDetail({...value,attendees:value.attendees??[]})).catch(()=>undefined)},delay)
    return()=>window.clearTimeout(timer)
  },[detail,visitId])
  useEffect(() => {
    let active = true;
    directoryApi
      .list()
      .then((value) => {
        if (active) setDirectory(value);
      })
      .catch(() => {
        if (active) setDirectory([]);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    opportunityApi
      .list({ visitId })
      .then((value) => {
        if (active) {setOpportunities(value);setLinks("ready");}
      })
      .catch(() => {if(active)setLinks("failed")});
    return () => {
      active = false;
    };
  }, [visitId,linkRetry]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !previewAttachment) exitDetail();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  const selectedTask = useRef<HTMLElement>(null);
  useEffect(() => {
    if(closureOpen)return;
    if (!loading && focusReport) {
      const reportButton = document.querySelector<HTMLButtonElement>('[aria-controls="visit-report-panel"]');
      if (reportButton) {
        reportButton.focus({ preventScroll: true });
        reportButton.scrollIntoView?.({ block: "start" });
        return;
      }
    }
    if (!loading && selectedTask.current) {
      selectedTask.current.focus();
      selectedTask.current.scrollIntoView?.({ block: "nearest" });
    } else closeButton.current?.focus();
  }, [loading, taskId,closureOpen,focusReport]);
  const groups =
    detail?.tasks.reduce<Record<string, VisitTaskDetail[]>>((all, task) => {
      const key = String(task.origin);
      (all[key] ??= []).push(task);
      return all;
    }, {}) ?? {};
  const completed =
    detail?.tasks.filter(
      (task) => taskStatus[String(task.status)] === "Completed",
    ).length ?? 0;
  const pendingResults = detail
    ? detail.tasks.length - completed + (detail.planActions ?? []).filter(
        action => action.progress < 100 && action.state !== "cancelled",
      ).length
    : 0;
  const attachments = detail?.attachments ?? [];
  const photos=attachments.filter((item)=>item.contentType.startsWith("image/"));
  const guidance = detail ? guide(detail.status,detail.capabilities) : null;
  const state = detail ? visitState(detail.status)[0] : null;
  const showStartVisit = detail && (state === "Approved" || state === "InPreparation") &&
    (detail.capabilities.canStartVisit || detail.capabilities.canCancelVisit);
  const startHint = showStartVisit && !detail.capabilities.canStartVisit
    ? Date.now() >= new Date(detail.endsAt).getTime()
      ? "El horario programado terminó. La visita pasará a Informe pendiente."
      : `Podrás iniciar la visita desde el ${dateTime.format(new Date(detail.startsAt))}.`
    : null;
  const reachedDeadline = state === "ReportPending" &&
    detail?.history.some((entry) => entry.action === "visit.report_pending");
  const openOpportunityForm = () => {
    setError("");
    setNotice("");
    if(!detail || links!=="ready")return;
    if(!creationKey.current) {
      creationKey.current=globalThis.crypto?.randomUUID?.() || "opportunity-"+detail.id+"-"+Date.now();
      setOpportunity(current=>({...current,...suggestedFields(detail), followUpAt:defaultFollowUp()}));
    }
    setOpportunityOpen(true);
  };
  const closeOpportunityForm = () => {
    if(creating.current)return;
    setOpportunityOpen(false);
    setError("");
  };
  const recover = async (errorValue: unknown) => {
    setError(apiErrorMessage(errorValue));
    if (errorValue instanceof ApiError && errorValue.status === 409) {
      try {
        setDetail(await visitApi.getDetail(visitId));
      } catch {
        /* Keep original conflict. */
      }
    }
  };
  const moveVisit=async(action:"start"|"finish")=>{
    setBusy(action);setError("");setNotice("")
    try{
      const value=action==="start"?await visitApi.start(visitId):await visitApi.finish(visitId)
      setDetail({...value,attendees:value.attendees??[]})
      setNotice(action==="start"?"Visita iniciada. Ya puedes registrar la ejecución.":"Visita finalizada. Completa el informe para cerrarla.")
    }catch(errorValue){await recover(errorValue)}finally{setBusy("")}
  }
  const cancelVisit=async()=>{
    const reason=cancelReason.trim()
    if(!reason){setError("Explica por qué se suspendió la visita.");return}
    setBusy("cancel");setError("");setNotice("")
    try{
      const value=await visitApi.cancel(visitId,reason)
      setDetail({...value,attendees:value.attendees??[]})
      setCancelOpen(false);setCancelReason("")
      setSections(current=>({...current,comments:true}))
      setNotice("Visita anulada. La justificación quedó en Comentarios generales.")
    }catch(errorValue){await recover(errorValue)}finally{setBusy("")}
  }
  const saveSchedule=async()=>{
    if(!reschedule||busy)return
    const start=followUpUtc(reschedule.start), end=followUpUtc(reschedule.end)
    if(!start||!end||Date.parse(start)<=Date.now()||Date.parse(end)<=Date.parse(start)){
      setError("Selecciona un horario futuro y un término posterior al inicio.")
      return
    }
    setBusy("reschedule");setError("");setNotice("")
    try{
      const value=await visitApi.reschedule(visitId,start,end)
      setDetail({...value,attendees:value.attendees??[]})
      setReschedule(null)
      setNotice("Visita reagendada y enviada para aprobación.")
    }catch(errorValue){await recover(errorValue)}finally{setBusy("")}
  }
  const updateTask = async (task: VisitTaskDetail, status: string) => {
    if (taskStatus[String(task.status)] === status) return;
    setBusy(`status-${task.id}`);
    setError("");
    setNotice("");
    try {
      const result = await visitApi.updateTaskStatus(
        visitId,
        task.id,
        status,
        task.version,
      );
      setDetail(
        (current) =>
          current && {
            ...current,
            status: result.visitStatus,
            tasks: current.tasks.map((item) =>
              item.id === task.id
                ? { ...item, status: result.status, version: result.version }
                : item,
            ),
          },
      );
      const label =
        taskOptions.find(([value]) => value === status)?.[1] || status;
      setNotice(`La acción “${task.title}” ahora está ${label.toLowerCase()}.`);
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const addTaskComment = async (task: VisitTaskDetail) => {
    const text = taskComments[task.id]?.trim();
    if (!text) return;
    const operation = `task-comment-${task.id}`;
    setBusy(operation);
    setError("");
    try {
      const result = await visitApi.addTaskComment(
        visitId,
        task.id,
        text,
        newKey(operation),
      );
      setDetail(
        (current) =>
          current && {
            ...current,
            status: result.visitStatus,
            tasks: current.tasks.map((item) =>
              item.id === task.id
                ? {
                    ...item,
                    comments: [
                      ...item.comments,
                      {
                        id: result.id,
                        text: result.text,
                        author: {
                          id: result.authorUserId,
                          displayName:
                            result.authorUserId === current.seller.id
                              ? current.seller.displayName
                              : "Directorio",
                        },
                        createdAt: result.createdAt,
                      },
                    ],
                  }
                : item,
            ),
          },
      );
      setTaskComments((current) => ({ ...current, [task.id]: "" }));
      delete keys.current[operation];
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const addGeneralComment = async () => {
    const text = generalComment.trim();
    if (!text) return;
    const operation = "visit-comment";
    setBusy(operation);
    setError("");
    try {
      const result = await visitApi.addVisitComment(
        visitId,
        text,
        newKey(operation),
      );
      setDetail(
        (current) =>
          current && {
            ...current,
            status: result.visitStatus,
            comments: [
              ...current.comments,
              {
                id: result.id,
                text: result.text,
                author: {
                  id: result.authorUserId,
                  displayName:
                    result.authorUserId === current.seller.id
                      ? current.seller.displayName
                      : "Directorio",
                },
                createdAt: result.createdAt,
              },
            ],
          },
      );
      setGeneralComment("");
      delete keys.current[operation];
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const addBoardTask = async () => {
    const text = boardTask.trim();
    if (!text) return;
    const operation = "board-task";
    setBusy(operation);
    setError("");
    try {
      const result = await visitApi.addBoardTask(
        visitId,
        text,
        null,
        newKey(operation),
      );
      setDetail(
        (current) =>
          current && {
            ...current,
            tasks: [
              ...current.tasks,
              {
                id: result.id,
                title: result.text,
                assignee: current.seller,
                origin: result.origin || "Board",
                status: "Pending",
                isRequired: true,
                version: result.version || 0,
                comments: [],
              },
            ],
          },
      );
      setBoardTask("");
      delete keys.current[operation];
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const saveReport = async () => {
    setBusy("report");
    setError("");
    try {
      const result = await visitApi.saveReport(visitId, report);
      setDetail(
        (current) =>
          current && {
            ...current,
            status: result.status,
            report: result.report,
          },
      );
      setReport({
        summary: result.report.summary,
        activitiesPerformed: result.report.activitiesPerformed,
        needs: result.report.needs,
        agreements: result.report.agreements,
        nextSteps: result.report.nextSteps,
        observations: result.report.observations,
      });
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const addFieldTask = async () => {
    const text = fieldTask.trim();
    if (!text) return;
    const operation = "field-task";
    setBusy(operation);
    setError("");
    try {
      const result = await visitApi.addFieldTask(
        visitId,
        text,
        newKey(operation),
      );
      setDetail(
        (current) =>
          current && {
            ...current,
            status: result.visitStatus,
            tasks: [
              ...current.tasks,
              {
                id: result.id,
                title: result.text,
                assignee: current.seller,
                origin: result.origin || "Field",
                status: "Pending",
                isRequired: false,
                version: result.version || 0,
                comments: [],
              },
            ],
          },
      );
      setFieldTask("");
      delete keys.current[operation];
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const uploadAttachment = async () => {
    if (!attachmentFiles.length) return;
    const selectedPhotos=attachmentFiles.filter((file)=>file.type.startsWith("image/")).length;
    if(photos.length+selectedPhotos>10){setError(`Puedes adjuntar ${10-photos.length} foto${10-photos.length===1?"":"s"} más en esta visita.`);return}
    setBusy("attachment");
    setError("");
    setNotice("");
    try {
      const uploaded:VisitDetail["attachments"]=[];
      let savedBytes=0;
      for(const original of attachmentFiles){const file=await optimizeUploadImage(original);savedBytes+=original.size-file.size;uploaded.push(await visitApi.uploadAttachment(visitId,file,attachmentDescription));}
      setDetail(
        (current) =>
          current && {
            ...current,
            attachments: [...(current.attachments ?? []), ...uploaded],
          },
      );
      setAttachmentFiles([]);
      if (attachmentInput.current) attachmentInput.current.value = "";
      setAttachmentDescription("");
      setNotice(`Se adjuntó${uploaded.length===1?"":"n"} ${uploaded.length} archivo${uploaded.length===1?"":"s"} al informe.${savedBytes>0?` Las fotografías se optimizaron y ahorraron ${(savedBytes/1048576).toFixed(2)} MB.`:""}`);
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const downloadAttachment = async (id: number, name: string) => {
    setBusy(`download-${id}`);
    setError("");
    try {
      const blob = await visitApi.downloadAttachment(visitId, id);
      const url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const deleteAttachment = async (id: number, name: string) => {
    if (!confirm(`¿Eliminar “${name}”?`)) return;
    setBusy(`delete-${id}`);
    setError("");
    setNotice("");
    try {
      await visitApi.deleteAttachment(visitId, id);
      setDetail(
        (current) =>
          current && {
            ...current,
            attachments: (current.attachments ?? []).filter(
              (item) => item.id !== id,
            ),
          },
      );
      setNotice(`Se eliminó “${name}”.`);
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const fileSize = (bytes: number) =>
    bytes < 1024 * 1024
      ? `${Math.max(1, Math.round(bytes / 1024))} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  const addAttendee = async () => {
    if (!attendeeChoice || !detail) return;
    setBusy("attendee");
    setError("");
    try {
      const saved = await visitApi.addAttendee(detail.id, attendeeChoice);
      setDetail(
        (current) =>
          current && {
            ...current,
            attendees: (current.attendees ?? []).some((x) => x.id === saved.id)
              ? (current.attendees ?? [])
              : [...(current.attendees ?? []), saved],
          },
      );
      setAttendeeChoice(0);
      setNotice(`${saved.displayName} fue agregado como asistente.`);
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const removeAttendee = async (id: number, name: string) => {
    if (!detail) return;
    setBusy(`attendee-${id}`);
    setError("");
    try {
      await visitApi.removeAttendee(detail.id, id);
      setDetail(
        (current) =>
          current && {
            ...current,
            attendees: current.attendees.filter((x) => x.id !== id),
          },
      );
      setNotice(`${name} fue retirado de la visita.`);
    } catch (e) {
      await recover(e);
    } finally {
      setBusy("");
    }
  };
  const downloadReport = async () => {
    if (!detail) return;
    setBusy("report-pdf");
    setError("");
    try {
      downloadVisitReport(await prepareVisitReport(detail,(id)=>visitApi.downloadAttachment(visitId,id)), detail.id);
    } catch {
      setError("No fue posible generar el informe PDF. Inténtalo nuevamente.");
    } finally {
      setBusy("");
    }
  };
  const createOpportunity = async () => {
    if (!detail || creating.current || !creationKey.current || !opportunity.title.trim() || !opportunity.description.trim())
      return;
    const followUpAt=followUpUtc(opportunity.followUpAt);
    if(!followUpAt || Date.parse(followUpAt)<=Date.now()){setError("Elige una fecha de seguimiento futura en hora de Santiago.");return;}
    creating.current=true;
    setBusy("opportunity");
    setError("");
    try {
      const saved = await opportunityApi.createFromVisit(
        detail.id,
        {
          title: opportunity.title.trim(),
          description: opportunity.description.trim(),
          estimatedAmount: opportunity.estimatedAmount
            ? Number(opportunity.estimatedAmount)
            : null,
          priority: opportunity.priority,
          estimatedCloseDate: opportunity.estimatedCloseDate || null,
          nextAction: opportunity.nextAction.trim(),
          followUpAt,
          attachmentIds: opportunity.attachmentIds,
          ...(opportunity.assignmentIds.length?{assignmentIds:opportunity.assignmentIds}:{}),
        },
        creationKey.current,
      );
      creationKey.current=null;
      setOpportunities(current=>[saved,...current.filter(x=>x.id!==saved.id)]);
      onCommercialChange?.();
      setOpportunity({
        title: "",
        description: "",
        estimatedAmount: "",
        priority: 1,
        estimatedCloseDate: "",
        nextAction: "Contactar al cliente para acordar el próximo paso",
        followUpAt: defaultFollowUp(),
        attachmentIds: [],
        assignmentIds: [],
      });
      setOpportunityOpen(false);
      setNotice(`Se creó la oportunidad “${saved.title}”. Ábrela para continuar el seguimiento.`);
    } catch (e) {
      await recover(e);
    } finally {
      creating.current=false;
      setBusy("");
    }
  };

  return (
    <div className="backdrop visit-detail-backdrop" onMouseDown={exitDetail}>
      <section
        ref={dialog} tabIndex={-1}
        className="modal visit-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-detail-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="visit-detail-header">
          <div className="visit-title">
            <p>Detalle de visita</p>
            <h2 id="visit-detail-title">
              {detail?.client.tradeName ||
                detail?.client.businessName ||
                `Visita #${visitId}`}
            </h2>
          </div>
          <button
            ref={closeButton}
            className="visit-close"
            type="button"
            aria-label={closureOpen?"Salir del cierre":"Cerrar detalle de visita"}
            onClick={exitDetail}
          >
            ×
          </button>
          {detail && (
            <div className="visit-meta">
              <span className="status" data-status={state}>
                {guidance?.label}
              </span>
              <strong>
                {dateTime.formatRange(
                  new Date(detail.startsAt),
                  new Date(detail.endsAt),
                )}
              </strong>
              <span>⌖ {detail.location}</span>
            </div>
          )}
        </header>
        <div className="visit-detail-scroll">
          {loading && (
            <p className="visit-loading" role="status">
              Cargando detalle…
            </p>
          )}
          {error && (
            <div className="form-error" role="alert">
              {error}
              {!detail&&!loading&&<button className="secondary" onClick={()=>{setError("");setLoading(true);setDetailRetry(x=>x+1)}}>Reintentar</button>}
            </div>
          )}
          {notice &&
            !closureOpen &&
            !opportunityOpen &&
            !opportunityDetailId && (
              <div className="form-success" role="status">
                {notice}
              </div>
            )}
          {detail && (
            <div
              className={`visit-detail-content${closureOpen ? " is-closing" : ""}${opportunityOpen ? " is-opportunity" : ""}${opportunityDetailId ? " is-opportunity-detail" : ""}${detail.capabilities.canClose ? " can-close" : ""}`}
            >
              {!closureOpen && <section className="visit-guidance" aria-label="Siguiente paso">
                <strong id="visit-next-step">{startHint || (reachedDeadline
                  ? detail.capabilities.canRescheduleVisit
                    ? "El horario terminó sin un inicio registrado. Si la visita se realizó, completa el informe. También puedes anularla o reagendarla."
                    : "El horario programado terminó y la visita pasó a Informe pendiente. Completa el informe para cerrarla."
                  : detail.capabilities.canClose && state === "ReportPending"
                    ? "Adjunta las evidencias que necesites y pulsa Completar informe. Revisa las acciones antes de confirmar."
                    : guidance?.info)}</strong>
                {detail.decisionNote && <p>{detail.decisionNote}</p>}
              </section>}
              {detail.tasks.length>0 && <div className="visit-progress-card">
                <div>
                  <strong>Avance de acciones internas</strong>
                  <span>
                    {completed} de {detail.tasks.length} completadas
                  </span>
                </div>
                <div
                  className="visit-progress-track"
                  role="progressbar"
                  aria-label="Avance de acciones internas"
                  aria-valuemin={0}
                  aria-valuemax={detail.tasks.length}
                  aria-valuenow={completed}
                >
                  <i
                    style={{
                      width: `${detail.tasks.length ? (completed / detail.tasks.length) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>}
              {(detail.capabilities.canCreateOpportunity ||
                opportunities.length > 0) && (
                <section className="visit-opportunities">
                  {opportunityDetailId ? (
                    <OpportunityDetail
                      opportunityId={opportunityDetailId}
                    readOnly={readOnlyCommercial}
                    onUpdated={updated=>{setOpportunities(current=>current.map(item=>item.id===updated.id?updated:item));onCommercialChange?.()}}
                      onBack={() => setOpportunityDetailId(null)}
                    />
                  ) : (
                    <>
                      {links==="failed" ? <div className="form-error" role="alert">No se pudieron comprobar las oportunidades de esta visita. <button type="button" onClick={()=>{setLinks("loading");setLinkRetry(v=>v+1)}}>Reintentar</button></div> :
                      links==="loading" ? <p role="status">Buscando oportunidades vinculadas…</p> :
                      <div className="visit-opportunities-head">
                        <div>
                          <p>
                            {opportunityOpen
                              ? "Nueva oportunidad"
                              : "Oportunidades vinculadas"}
                          </p>
                          <strong>
                            {opportunityOpen
                              ? "Registra la necesidad comercial detectada"
                              : opportunities.length ? "Abre una oportunidad para continuar la gestión." : "Sin oportunidades vinculadas."}
                          </strong>
                        </div>
                        {detail.capabilities.canCreateOpportunity && !opportunityOpen &&
                          <button type="button" onClick={openOpportunityForm}>Nueva oportunidad</button>}
                      </div>}
                      {!opportunityOpen && opportunities.length > 0 && (
                        <div className="visit-opportunity-items">
                          {opportunities.map((item) => (
                            <article
                              key={item.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setOpportunityDetailId(item.id)}
                              onKeyDown={(event) => {
                                if (
                                  event.key === "Enter" ||
                                  event.key === " "
                                ) {
                                  event.preventDefault();
                                  setOpportunityDetailId(item.id);
                                }
                              }}
                            >
                              <strong>{item.title}</strong>
                              <span>{quoteState(item) ? [item.quoteNumber,quoteLabel(item)].filter(Boolean).join(" · ") : item.nextAction || item.description}</span>
                            </article>
                          ))}
                        </div>
                      )}
                      {opportunityOpen && (
                        <div className="opportunity-create-form">
                          <aside className="opportunity-inheritance">
                            <div>
                              <strong>Informe de visita incluido</strong>
                              <p>
                                {detail.client.tradeName || detail.client.businessName} · {detail.contact?.fullName || "Sin contacto"} · {detail.seller.displayName}
                              </p>
                              <p>Revisa y ajusta los datos del informe antes de crear la oportunidad. El informe original se conserva.
                              </p>
                            </div>
                            {attachments.length>0 && <span>
                              {attachments.length} documento
                              {attachments.length === 1 ? "" : "s"} disponible
                              {attachments.length === 1 ? "" : "s"}
                            </span>}
                          </aside>
                          <div>
                            <label>
                              Título
                              <input
                                autoFocus
                                value={opportunity.title}
                                onChange={(e) =>
                                  setOpportunity({
                                    ...opportunity,
                                    title: e.target.value,
                                  })
                                }
                                maxLength={200}
                                placeholder="Ej. Modernización sistema de bombeo"
                              />
                            </label>
                            <label>
                              Prioridad
                              <select
                                value={opportunity.priority}
                                onChange={(e) =>
                                  setOpportunity({
                                    ...opportunity,
                                    priority: Number(e.target.value),
                                  })
                                }
                              >
                                <option value={0}>Baja</option>
                                <option value={1}>Normal</option>
                                <option value={2}>Alta</option>
                              </select>
                            </label>
                          </div>
                          <div>
                            <label>
                              Próxima acción
                              <input
                                value={opportunity.nextAction}
                                onChange={(e) => setOpportunity({...opportunity,nextAction:e.target.value})}
                                maxLength={500}
                                placeholder="Ej. Confirmar especificaciones con el cliente"
                              />
                            </label>
                            <DateTime24
                              label="Seguimiento (hora de Santiago)"
                              value={opportunity.followUpAt}
                              onValue={(followUpAt) => setOpportunity({...opportunity, followUpAt})}
                            />
                          </div>
                          <label>
                            Descripción
                            <textarea
                              value={opportunity.description}
                              onChange={(e) =>
                                setOpportunity({
                                  ...opportunity,
                                  description: e.target.value,
                                })
                              }
                              maxLength={8000}
                              placeholder="Describe la necesidad y el alcance comercial detectado"
                            />
                          </label>
                          {detail.planActions?.some(a=>a.state!=="cancelled")&&
                            <fieldset className="opportunity-links">
                              <legend>Acciones de origen (opcional)</legend>
                              <p>Marca las acciones de esta visita que generaron la oportunidad.</p>
                              {detail.planActions.filter(a=>a.state!=="cancelled").map(a=>
                                <label key={a.assignmentId}>
                                  <input type="checkbox" checked={opportunity.assignmentIds.includes(a.assignmentId)}
                                    onChange={e=>setOpportunity({...opportunity,assignmentIds:e.target.checked
                                      ?[...opportunity.assignmentIds,a.assignmentId]
                                      :opportunity.assignmentIds.filter(id=>id!==a.assignmentId)})}/>
                                  <span>{a.planName} · {a.title}</span>
                                </label>)}
                            </fieldset>}
                          <details className="commercial-extras"><summary>Monto, fecha estimada y documentos (opcional)</summary><div>
                            <label>
                              Monto estimado (opcional)
                              <input
                                type="number"
                                min="0"
                                value={opportunity.estimatedAmount}
                                onChange={(e) =>
                                  setOpportunity({
                                    ...opportunity,
                                    estimatedAmount: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <label>
                              Fecha estimada (opcional)
                              <input
                                type="date"
                                value={opportunity.estimatedCloseDate}
                                onChange={(e) =>
                                  setOpportunity({
                                    ...opportunity,
                                    estimatedCloseDate: e.target.value,
                                  })
                                }
                              />
                            </label>
                          </div>
                          {attachments.length > 0 && (
                            <fieldset>
                              <legend>Evidencias de esta oportunidad</legend>
                              <p>
                                Selecciona únicamente las fotografías o
                                documentos relacionados con esta oportunidad.
                              </p>
                              {attachments.map((item) => (
                                <label key={item.id}>
                                  <input
                                    type="checkbox"
                                    checked={opportunity.attachmentIds.includes(
                                      item.id,
                                    )}
                                    onChange={(e) =>
                                      setOpportunity({
                                        ...opportunity,
                                        attachmentIds: e.target.checked
                                          ? [
                                              ...opportunity.attachmentIds,
                                              item.id,
                                            ]
                                          : opportunity.attachmentIds.filter(
                                              (id) => id !== item.id,
                                            ),
                                      })
                                    }
                                  />
                                  {item.originalName}
                                </label>
                              ))}
                            </fieldset>
                          )}
                          </details>
                          <div className="opportunity-form-actions">
                            <button
                              type="button"
                              onClick={closeOpportunityForm}
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              className="primary"
                              disabled={
                                !opportunity.title.trim() ||
                                !opportunity.description.trim() ||
                                !opportunity.nextAction.trim() ||
                                !opportunity.followUpAt ||
                                busy === "opportunity"
                              }
                              onClick={createOpportunity}
                            >
                              {busy === "opportunity"
                                ? "Creando…"
                                : "Crear oportunidad"}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
              {closureOpen && detail.capabilities.canClose && (
                <VisitClosurePanel
                  detail={detail}
                  initialReport={report}
                  onBusy={value=>{closureBusy.current=value}}
                  onDirty={()=>{closureDirty.current=true}}
                  onEvidenceUploaded={file => setDetail(current => current && ({
                    ...current, attachments: [...current.attachments, file],
                  }))}
                  onCancel={leaveClosure}
                  onClosed={(value) => {
                    setDetail(value);
                    closureDirty.current=false;
                    setClosureOpen(false);
                    setNotice(
                      "La visita fue cerrada correctamente. El informe quedó disponible en modo consulta.",
                    );
                  }}
                />
              )}
              <div className="visit-context">
                <Accordion
                  id="visit-info"
                  title="Información de la visita"
                  open={sections.info}
                  onToggle={() => toggle("info")}
                >
                  <dl className="visit-facts">
                    <div>
                      <dt>Contacto cliente</dt>
                      <dd>
                        {detail.contact?.fullName || "Sin contacto específico"}
                      </dd>
                    </div>
                    <div>
                      <dt>Vendedor</dt>
                      <dd>{detail.seller.displayName}</dd>
                    </div>
                    <div>
                      <dt>Creada por</dt>
                      <dd>
                        {detail.creator?.displayName || "Sin registro histórico"}
                      </dd>
                    </div>
                    <div>
                      <dt>Aprobada por</dt>
                      <dd>{detail.approver?.displayName || "Pendiente"}</dd>
                    </div>
                  </dl>
                  <div className="visit-copy">
                    <h4>Objetivo</h4>
                    <p>{detail.objective}</p>
                  </div>
                </Accordion>
                <Accordion
                  id="visit-attachments"
                  title={`Evidencias para el informe · ${photos.length}/10 fotos`}
                  count={attachments.length}
                  open={sections.attachments}
                  onToggle={() => toggle("attachments")}
                >
                  <div className="attachment-list">
                    {attachments.map((item) => (
                      <article key={item.id}>
                        <div className="attachment-icon" aria-hidden="true">
                          {item.contentType === "application/pdf" ? "PDF" : "IMG"}
                        </div>
                        <div>
                          <strong>{item.originalName}</strong>
                          <span>
                            {fileSize(item.sizeBytes)} ·{" "}
                            {item.uploadedBy.displayName}
                          </span>
                          {item.description && <p>{item.description}</p>}
                        </div>
                        <div className="attachment-actions">
                          {canPreviewAttachment(item.contentType) && (
                            <button
                              type="button"
                              onClick={() => setPreviewAttachment(item)}
                            >
                              Ver
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy === `download-${item.id}`}
                            onClick={() =>
                              downloadAttachment(item.id, item.originalName)
                            }
                          >
                            Descargar
                          </button>
                          {detail.capabilities.canUploadAttachment && (
                            <button
                              type="button"
                              className="danger-link"
                              disabled={busy === `delete-${item.id}`}
                              onClick={() =>
                                deleteAttachment(item.id, item.originalName)
                              }
                            >
                              Eliminar
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                    {!attachments.length && (
                      <p className="empty-copy">
                        Aún no hay evidencias adjuntas.
                      </p>
                    )}
                  </div>
                  {detail.capabilities.canUploadAttachment && (
                    <div className="attachment-upload">
                      <label>
                        Archivo
                        <input
                          ref={attachmentInput}
                          id="attachment-input"
                          aria-label="Archivo"
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,application/pdf"
                          onChange={(e) => setAttachmentFiles(Array.from(e.target.files??[]))}
                        />
                      </label>
                      <label>
                        Descripción opcional
                        <input
                          aria-label="Descripción opcional"
                          value={attachmentDescription}
                          onChange={(e) =>
                            setAttachmentDescription(e.target.value)
                          }
                          placeholder="Ej. Placa del equipo inspeccionado"
                          maxLength={500}
                        />
                      </label>
                      <button
                        type="button"
                        className="primary"
                        aria-label="Adjuntar archivo"
                        disabled={!attachmentFiles.length || busy === "attachment"}
                        onClick={uploadAttachment}
                      >
                        {busy === "attachment"
                          ? "Adjuntando…"
                          : `Adjuntar ${attachmentFiles.length||""} archivo${attachmentFiles.length===1?"":"s"}`}
                      </button>
                      <small>
                        Puedes seleccionar varios archivos. Máximo 10 fotos por visita y 10 MB por archivo.
                        La descripción ayuda a identificar cada evidencia en el informe.
                      </small>
                    </div>
                  )}
                </Accordion>
                {(detail.capabilities.canEditReport || detail.report) &&
                  !detail.capabilities.canClose && (
                    <Accordion
                      id="visit-report"
                      title="Informe de visita"
                      open={sections.report}
                      onToggle={() => toggle("report")}
                    >
                      {detail.capabilities.canEditReport ? (
                        <div className="visit-report-form">
                          <label>
                            Resumen de la visita
                            <textarea
                              value={report.summary}
                              onChange={(e) =>
                                setReport({ ...report, summary: e.target.value })
                              }
                              placeholder="Resultado general de la visita"
                              maxLength={4000}
                            />
                          </label>
                          <label>
                            Actividades realizadas
                            <textarea
                              value={report.activitiesPerformed}
                              onChange={(e) =>
                                setReport({
                                  ...report,
                                  activitiesPerformed: e.target.value,
                                })
                              }
                              placeholder="Qué se realizó con el cliente"
                              maxLength={8000}
                            />
                          </label>
                          <div className="report-grid">
                            <label>
                              Necesidades detectadas
                              <textarea
                                value={report.needs}
                                onChange={(e) =>
                                  setReport({ ...report, needs: e.target.value })
                                }
                              />
                            </label>
                            <label>
                              Acuerdos
                              <textarea
                                value={report.agreements}
                                onChange={(e) =>
                                  setReport({
                                    ...report,
                                    agreements: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <label>
                              Próximos pasos
                              <textarea
                                value={report.nextSteps}
                                onChange={(e) =>
                                  setReport({
                                    ...report,
                                    nextSteps: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <label>
                              Observaciones
                              <textarea
                                value={report.observations}
                                onChange={(e) =>
                                  setReport({
                                    ...report,
                                    observations: e.target.value,
                                  })
                                }
                              />
                            </label>
                          </div>
                          <button
                            type="button"
                            className="primary report-save"
                            disabled={busy === "report"}
                            onClick={saveReport}
                          >
                            {busy === "report" ? "Guardando…" : "Guardar informe"}
                          </button>
                          <div className="field-task-form">
                            <strong>Nueva tarea detectada en terreno</strong>
                            <div>
                              <input
                                value={fieldTask}
                                onChange={(e) => setFieldTask(e.target.value)}
                                placeholder="Ej. Preparar propuesta técnica adicional"
                                maxLength={500}
                              />
                              <button
                                type="button"
                                disabled={
                                  !fieldTask.trim() || busy === "field-task"
                                }
                                onClick={addFieldTask}
                              >
                                Agregar tarea
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="visit-copy">
                          <h4>Resumen</h4>
                          <p>{detail.report?.summary || "Sin información."}</p>
                          <h4>Actividades realizadas</h4>
                          <p>
                            {detail.report?.activitiesPerformed ||
                              "Sin información."}
                          </p>
                          <h4>Necesidades detectadas</h4>
                          <p>{detail.report?.needs || "Sin información."}</p>
                          <h4>Acuerdos</h4>
                          <p>{detail.report?.agreements || "Sin información."}</p>
                          <h4>Próximos pasos</h4>
                          <p>{detail.report?.nextSteps || "Sin información."}</p>
                          <h4>Observaciones</h4>
                          <p>
                            {detail.report?.observations || "Sin información."}
                          </p>
                        </div>
                      )}
                    </Accordion>
                  )}
              </div>
              <div className="visit-work">
                <Accordion
                  id="visit-tasks"
                  title="Acciones"
                  count={detail.tasks.length+(detail.planActions?.length??0)}
                  open={sections.tasks}
                  onToggle={() => toggle("tasks")}
                >
                  {[...groupPlanActions(detail.planActions)].map(([planId, plan])=><div className="task-group" key={planId}>
                    <h4>Plan de acción · {plan.name}</h4>
                    {plan.actions.map(a=><article key={a.assignmentId} className="detail-task">
                      <strong>{a.title}</strong>
                      <p>{a.deliverable}</p>
                      <p>{a.resultProgress==null?"Avance actual · "+a.progress+" %":
                        a.resultProgress===0?"Pendiente en esta visita":"Resultado de la visita · "+a.resultProgress+" %"}</p>
                      {a.comment&&<p>{a.comment}</p>}
                      {a.attachmentId&&<small>Evidencia · {detail.attachments.find(f=>f.id===a.attachmentId)?.originalName}</small>}
                    </article>)}
                  </div>)}
                  {!detail.tasks.length && !detail.planActions?.length && (
                    <p className="empty-copy">No hay acciones registradas.</p>
                  )}
                  {detail.capabilities.canClose && pendingResults > 0 && (
                    <p className="task-close-hint">
                      {pendingResults === 1
                        ? "Registra el resultado de 1 acción al completar el informe."
                        : "Registra el resultado de " + pendingResults + " acciones al completar el informe."}
                    </p>
                  )}
                  {Object.entries(groups).map(([origin, tasks]) => {
                    const shared = sharedActionDetails(tasks, detail.capabilities.canUpdateTasks);
                    const first = tasks[0];
                    return (
                      <div className="task-group" key={origin}>
                        <div className="action-heading">
                          <h4>{originLabel[origin] || "Acciones internas"}</h4>
                          {shared.assignee && <span>{first.assignee?.displayName || "Responsable no disponible"}</span>}
                          {shared.due && first.dueAt && <span>Vence {dateTime.format(new Date(first.dueAt))}</span>}
                          {shared.status && <span className="task-state">{actionState(first)}</span>}
                        </div>
                        {originLabel[origin] === "Acciones del vendedor" && !detail.capabilities.canUpdateTasks && !detail.capabilities.canClose && (
                          <p className="task-close-hint">El resultado y el avance de estas acciones se registran al cerrar la visita.</p>
                        )}
                        {tasks.map((task) => {
                          const currentStatus =
                            taskStatus[String(task.status)] || String(task.status);
                          const sellerAction = originLabel[String(task.origin)] === "Acciones del vendedor";
                          return (
                            <article className="detail-task visit-action" key={task.id}
                              ref={task.id === taskId ? selectedTask : undefined}
                              tabIndex={task.id === taskId ? -1 : undefined}
                              aria-label={task.id === taskId ? task.title : undefined}>
                              <div className="task-card-head">
                                <div>
                                  <strong>{task.title}</strong>
                                  {(!shared.assignee || (!shared.due && task.dueAt)) && (
                                    <small>
                                      {!shared.assignee && "Asignada a " + (task.assignee?.displayName || "responsable no disponible")}
                                      {!shared.due && task.dueAt && (!shared.assignee ? " · " : "") + "Vence " + dateTime.format(new Date(task.dueAt))}
                                    </small>
                                  )}
                                </div>
                                {!detail.capabilities.canUpdateTasks && !shared.status && (
                                  <span className="task-state">{actionState(task)}</span>
                                )}
                                {task.isRequired && (
                                  <span className="required-tag">Obligatoria</span>
                                )}
                              </div>
                              {detail.capabilities.canUpdateTasks ? (
                                <div
                                  className="task-status-control"
                                  aria-label={`Estado de ${task.title}`}
                                >
                                  {taskOptions.map(([value, label]) => (
                                    <button
                                      key={value}
                                      type="button"
                                      className={
                                        currentStatus === value ? "active" : ""
                                      }
                                      aria-pressed={currentStatus === value}
                                      aria-label={`Marcar ${task.title} como ${label}`}
                                      disabled={busy === `status-${task.id}`}
                                      onClick={() => updateTask(task, value)}
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              {task.resolutionNote && <p>{task.resolutionNote}</p>}
                            {task.evidenceNotApplicable && <small>Evidencia: no aplica</small>}
                            {task.evidenceId && <small>Evidencia: {detail.attachments.find(file => file.id === task.evidenceId)?.originalName}</small>}
                            {task.comments.length > 0 && (
                                <ul className="comment-stream">
                                  {task.comments.map((comment) => (
                                    <li key={comment.id}>
                                      <span>
                                        {comment.author.displayName.slice(0, 1)}
                                      </span>
                                      <div>
                                        <b>{comment.author.displayName}</b>
                                        <p>{comment.text}</p>
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {detail.capabilities.canComment && (!sellerAction || detail.capabilities.canUpdateTasks) && (
                                <div className="task-comment">
                                  <input
                                    aria-label={`Comentario para ${task.title}`}
                                    placeholder="Escribir un avance…"
                                    maxLength={2000}
                                    value={taskComments[task.id] || ""}
                                    onChange={(event) =>
                                      setTaskComments((current) => ({
                                        ...current,
                                        [task.id]: event.target.value,
                                      }))
                                    }
                                  />
                                  <button
                                    type="button"
                                    disabled={busy === `task-comment-${task.id}`}
                                    onClick={() => addTaskComment(task)}
                                  >
                                    Comentar
                                  </button>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    );
                  })}
                  {detail.capabilities.canAddBoardTask && (
                    <div className="board-task-form">
                      <label htmlFor="board-task">Nueva acción obligatoria</label>
                      <div>
                        <input
                          id="board-task"
                          value={boardTask}
                          onChange={(event) => setBoardTask(event.target.value)}
                          placeholder="Describe la acción para el vendedor"
                        />
                        <button
                          type="button"
                          disabled={busy === "board-task"}
                          onClick={addBoardTask}
                        >
                          Agregar acción
                        </button>
                      </div>
                    </div>
                  )}
                </Accordion>
                <Accordion
                  id="visit-attendees"
                  title="Asistentes"
                  count={detail.attendees.length}
                  open={sections.attendees}
                  onToggle={() => toggle("attendees")}
                >
                  <div className="visit-attendee-list">
                    {detail.attendees.map((item) => (
                      <article key={item.id}>
                        <div>
                          <strong>{item.displayName}</strong>
                          <span>{item.role || item.email}</span>
                        </div>
                        {detail.capabilities.canManageAttendees && (
                          <button
                            type="button"
                            disabled={busy === `attendee-${item.id}`}
                            onClick={() =>
                              removeAttendee(item.id, item.displayName)
                            }
                          >
                            Quitar
                          </button>
                        )}
                      </article>
                    ))}
                    {!detail.attendees.length && (
                      <p className="empty-copy">
                        Aún no hay asistentes confirmados.
                      </p>
                    )}
                  </div>
                  {detail.capabilities.canManageAttendees && (
                    <div className="visit-attendee-add">
                      <select
                        aria-label="Agregar asistente"
                        value={attendeeChoice}
                        onChange={(e) =>
                          setAttendeeChoice(Number(e.target.value))
                        }
                      >
                        <option value={0}>Selecciona una persona</option>
                        {directory
                          .filter(
                            (user) =>
                              !detail.attendees.some(
                                (item) => item.id === user.id,
                              ),
                          )
                          .map((user) => (
                            <option key={user.id} value={user.id}>
                              {user.displayName} — {user.role || user.email}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        disabled={!attendeeChoice || busy === "attendee"}
                        onClick={addAttendee}
                      >
                        Agregar asistente
                      </button>
                    </div>
                  )}
                </Accordion>
                <Accordion
                  id="visit-comments"
                  title="Comentarios generales"
                  count={detail.comments.length}
                  open={sections.comments}
                  onToggle={() => toggle("comments")}
                >
                  {detail.comments.length ? (
                    <ul className="comment-stream general-comments">
                      {detail.comments.map((comment) => (
                        <li key={comment.id}>
                          <span>{comment.author.displayName.slice(0, 1)}</span>
                          <div>
                            <b>{comment.author.displayName}</b>
                            <time>
                              {dateTime.format(new Date(comment.createdAt))}
                            </time>
                            <p>{comment.text}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-copy">Sin comentarios generales.</p>
                  )}
                  {detail.capabilities.canComment && (
                    <div className="general-comment-form">
                      <textarea
                        aria-label="Nuevo comentario general"
                        placeholder="Registra acuerdos, avances o información relevante…"
                        maxLength={2000}
                        value={generalComment}
                        onChange={(event) =>
                          setGeneralComment(event.target.value)
                        }
                      />
                      <button
                        type="button"
                        disabled={busy === "visit-comment"}
                        onClick={addGeneralComment}
                      >
                        Agregar comentario
                      </button>
                    </div>
                  )}
                </Accordion>
                <Accordion
                  id="visit-history"
                  title="Historial"
                  count={detail.history.length}
                  open={sections.history}
                  onToggle={() => toggle("history")}
                >
                  {detail.history.length ? (
                    <ol className="visit-history">
                      {detail.history.map((item) => (
                        <li key={item.id}>
                          <i />
                          <div>
                            <strong>{item.action}</strong>
                            <span>{item.actorName}</span>
                            {item.details && <p>{item.details}</p>}
                            <time>
                              {dateTime.format(new Date(item.createdAt))}
                            </time>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="empty-copy">Sin eventos registrados.</p>
                  )}
                </Accordion>
              </div>
            </div>
          )}
        </div>
        {cancelOpen && detail?.capabilities.canCancelVisit && (
          <section className="visit-cancel-panel" aria-labelledby="visit-cancel-title">
            <div>
              <small>Suspensión de visita</small>
              <h3 id="visit-cancel-title">Anular visita</h3>
              <p>La justificación quedará en Comentarios generales y en el historial de la visita.</p>
            </div>
            <label>
              Motivo de la suspensión
              <textarea autoFocus maxLength={2000} value={cancelReason} onChange={(event)=>setCancelReason(event.target.value)} placeholder="Ej. El cliente solicitó reprogramar la visita" />
              <small>{cancelReason.length} de 2000 caracteres</small>
            </label>
            <div className="visit-cancel-actions">
              <button type="button" className="secondary" disabled={busy==="cancel"} onClick={()=>{setCancelOpen(false);setCancelReason("");setError("")}}>Volver</button>
              <button type="button" className="danger-button" disabled={busy==="cancel"||!cancelReason.trim()} onClick={()=>void cancelVisit()}>{busy==="cancel"?"Anulando…":"Confirmar anulación"}</button>
            </div>
          </section>
        )}
        {reschedule && detail?.capabilities.canRescheduleVisit && (
          <section className="visit-cancel-panel" aria-label="Reagendar visita">
            <div><h3>Reagendar visita</h3><p>Selecciona el nuevo horario para volver a enviarla a aprobación.</p></div>
            <div>
              <DateTime24 label="Fecha de inicio" value={reschedule.start} onValue={start=>setReschedule({...reschedule,start})}/>
              <DateTime24 label="Fecha de término" value={reschedule.end} onValue={end=>setReschedule({...reschedule,end})}/>
            </div>
            <div className="visit-cancel-actions">
              <button type="button" className="secondary" disabled={!!busy} onClick={()=>{setReschedule(null);setError("")}}>Volver</button>
              <button type="button" disabled={!!busy} onClick={()=>void saveSchedule()}>Enviar para aprobación</button>
            </div>
          </section>
        )}
        <footer
          className={`visit-detail-footer${closureOpen ? " is-closing" : ""}${opportunityOpen ? " is-opportunity" : ""}${opportunityDetailId ? " is-opportunity-detail" : ""}`}
        >
          <span aria-live="polite">
            {closureOpen
              ? "Complete los pasos para cerrar la visita"
              : opportunityDetailId
                ? "Consulta comercial vinculada a esta visita"
                : opportunityOpen
                  ? "El informe y los documentos seleccionados quedarán vinculados"
                  : busy
                    ? "Procesando…"
                    : error
                      ? "Revisa la indicación mostrada"
                      : notice || ""}
          </span>
          <div>
            {closureOpen ? null : opportunityDetailId ? (
              <button
                type="button"
                className="secondary"
                onClick={() => setOpportunityDetailId(null)}
              >
                Volver a la visita
              </button>
            ) : opportunityOpen ? (
              <button
                type="button"
                className="secondary"
                onClick={closeOpportunityForm}
              >
                Volver al detalle
              </button>
            ) : (
              <>
                {detail?.capabilities.canDownloadReport && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy === "report-pdf"}
                    onClick={downloadReport}
                  >
                    {busy === "report-pdf"
                      ? "Generando PDF…"
                      : "Descargar informe PDF"}
                  </button>
                )}
                {showStartVisit && (
                  <button
                    type="button"
                    className="close-visit-action"
                    aria-describedby={startHint ? "visit-next-step" : undefined}
                    disabled={!detail.capabilities.canStartVisit || Boolean(busy) || cancelOpen}
                    onClick={() => void moveVisit("start")}
                  >
                    {busy === "start" ? "Iniciando…" : "Iniciar visita"}
                  </button>
                )}
                {detail?.capabilities.canFinishVisit && (
                  <button type="button" className="close-visit-action" disabled={Boolean(busy)||cancelOpen} onClick={()=>void moveVisit("finish")}>
                    {busy==="finish"?"Finalizando…":guidance?.action}
                  </button>
                )}
                {detail?.capabilities.canCancelVisit && !cancelOpen && !reschedule && (
                  <button type="button" className="danger-button" disabled={Boolean(busy)} onClick={()=>{setError("");setNotice("");setCancelOpen(true)}}>
                    Anular visita
                  </button>
                )}
                {detail?.capabilities.canRescheduleVisit && !cancelOpen && !reschedule && (
                  <button type="button" className="secondary" disabled={Boolean(busy)} onClick={()=>{
                    setError("");setNotice("");setReschedule({start:"",end:""})
                  }}>Reagendar visita</button>
                )}
                {detail?.capabilities.canEditPlanning && onEditPlanning && (
                  <button
                    type="button"
                    className="close-visit-action"
                    disabled={Boolean(busy)||cancelOpen||!!reschedule}
                    onClick={() => onEditPlanning(detail)}
                  >
                    {guidance?.action}
                  </button>
                )}
                {detail?.capabilities.canClose && (
                  <button
                    type="button"
                    aria-describedby="visit-next-step"
                    className="close-visit-action"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      setError("");
                      setNotice("");
                      setClosureOpen(true);
                    }}
                  >
                    {guidance?.action}
                  </button>
                )}
                <button type="button" className="secondary" onClick={onClose}>
                  Salir
                </button>
              </>
            )}
          </div>
        </footer>
        {previewAttachment && (
          <AttachmentPreview
            name={previewAttachment.originalName}
            contentType={previewAttachment.contentType}
            load={() =>
              visitApi.downloadAttachment(visitId, previewAttachment.id)
            }
            onClose={() => setPreviewAttachment(null)}
          />
        )}
      </section>
    </div>
  );
}
