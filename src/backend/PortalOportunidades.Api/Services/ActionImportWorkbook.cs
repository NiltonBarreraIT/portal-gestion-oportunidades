using ClosedXML.Excel;

namespace PortalOportunidades.Api.Services;

public static class ActionImportWorkbook
{
    internal static readonly string[] PlanHeaders=["Código","Nombre","Zona","Objetivo","Indicador","Inicio","Término"];
    internal static readonly string[] Headers=["Código","Iniciativa","Acción","Resultado esperado","Fecha límite",
        "Prioridad","Visita","Correos de vendedores","Cliente","Planta","Marca"];

    static IXLWorksheet Sheet(XLWorkbook book,string name,string[] columns,double[] widths)
    {
        var sheet=book.AddWorksheet(name);
        sheet.SheetView.FreezeRows(1);
        sheet.ShowGridLines=false;
        for(var i=0;i<columns.Length;i++)
        {
            sheet.Cell(1,i+1).Value=columns[i];
            sheet.Column(i+1).Width=widths[i];
            sheet.Column(i+1).Style.Alignment.WrapText=true;
            sheet.Column(i+1).Style.Alignment.Vertical=XLAlignmentVerticalValues.Center;
        }
        var header=sheet.Range(1,1,1,columns.Length);
        header.Style.Fill.BackgroundColor=XLColor.FromHtml("#13594D");
        header.Style.Font.FontColor=XLColor.White;
        header.Style.Font.Bold=true;
        sheet.Row(1).Height=28;
        return sheet;
    }

    public static byte[] Generate(bool pilot)
    {
        using var book=new XLWorkbook();
        book.Style.Font.FontName="Calibri";
        var plan=Sheet(book,"Plan",PlanHeaders,[20,32,18,55,40,17,17]);
        var actions=Sheet(book,"Acciones",Headers,[16,38,57,56,18,14,13,38,26,32,24]);
        var guide=Sheet(book,"Guía",["Campo","Cómo completarlo"],[28,95]);
        var notes=new (string,string)[]{
            ("Plan","Usa un código único por plan. Completa los siete campos en la fila 2. Las fechas de ejemplo son editables."),
            ("Acciones","Una fila por acción. Repite el nombre de la iniciativa para agrupar. Usa un código único por fila, por ejemplo SUR-01. Máximo 500 acciones."),
            ("Fechas","Usa fechas de Excel o texto AAAA-MM-DD. El vencimiento debe quedar dentro del plan. No uses fórmulas."),
            ("Prioridad y visita","Prioridad Alta, Media o Baja. Visita Sí o No. Las acciones de terreno se informan al cerrar la visita."),
            ("Responsable","Un correo de vendedor activo por acción. Si lo dejas vacío, asigna el vendedor en el borrador. Las visitas requieren un cliente de su cartera antes de publicar."),
            ("Cliente, planta y marca","Opcionales. Usa la razón social o nombre comercial registrado en el portal. Precisa el cliente para plantas homónimas."),
            ("Confirmación","La vista previa no guarda datos. Confirmar crea un borrador. Repetir el mismo archivo conserva el plan original. Para corregirlo, edita el borrador."),
            ("Piloto Zona Sur","Inicio propuesto 04-01-2027. Hitos a 30, 60 y 90 días. Comprueba fechas y nombres de clientes antes de publicar. Las plantas son referencias de trabajo.")
        };
        for(var i=0;i<notes.Length;i++){
            guide.Cell(i+2,1).Value=notes[i].Item1;
            guide.Cell(i+2,2).Value=notes[i].Item2;
            guide.Row(i+2).Height=45;
        }
        var start=new DateTime(2027,1,4);
        plan.Row(2).Height=58;
        plan.Cell("F2").Value=start;
        plan.Cell("G2").Value=start.AddDays(90);
        plan.Range("F2:G2").Style.DateFormat.Format="yyyy-mm-dd";
        actions.Column(5).Style.DateFormat.Format="yyyy-mm-dd";
        if(pilot){
            plan.Cell("A2").Value="SUR-2027";
            plan.Cell("B2").Value="Plan comercial Zona Sur 2027";
            plan.Cell("C2").Value="Sur";
            plan.Cell("D2").Value="Identificar base instalada y desarrollar oportunidades en cuentas prioritarias.";
            plan.Cell("E2").Value="Porcentaje de asignaciones aprobadas y oportunidades vinculadas";
            Pilot(actions,start);
        }
        using var stream=new MemoryStream();
        book.SaveAs(stream);
        return stream.ToArray();
    }

    static void Pilot(IXLWorksheet sheet,DateTime start)
    {
        string[] initiatives=["Mapeo de plantas, cuentas y base instalada","Base de contactos validada",
            "Visitas a mantenimiento, planificación y compras","Oportunidades por aplicación",
            "Oportunidades por marca y portafolio","Negocio de energía","Tableros y gabinetes inteligentes",
            "Desarrollo de cuentas foco","Automatización","Servicios y contratos de automatización"];
        var row=1;
        void Add(int n,string title,string result,bool visit=false,string plant="",string brand="")
        {
            row++;
            var days=n<=2?30:n<=5?60:90;
            string[] values=[$"SUR-{row-1:00}",$"{n:00} · {initiatives[n-1]}",title,result,"",
                n<=3?"Alta":"Media",visit?"Sí":"No","","",plant,brand];
            for(var i=0;i<values.Length;i++)sheet.Cell(row,i+1).Value=values[i];
            sheet.Cell(row,5).Value=start.AddDays(days);
            sheet.Row(row).Height=58;
            if(row%2==0)sheet.Range(row,1,row,11).Style.Fill.BackgroundColor=XLColor.FromHtml("#EDF6F3");
        }
        Add(1,"Priorizar instalaciones activas","Validar Laja, Santa Fe, Horcones, Nueva Aldea, Santa María y ENAP. Excluir plantas cerradas.");
        Add(1,"Revisar la base instalada de CMPC en Laja","Inventario de equipos, antigüedad y necesidades de reposición.",true,"Planta Laja","ABB");
        Add(1,"Identificar otras marcas instaladas","Matriz por cuenta de UE, Bernard Controls, KLINGER y Shinkawa.");
        Add(1,"Revisar compras, registro de proveedor y contratos marco","Estado de cada cuenta y vencimientos de contratos de repuestos.",brand:"ABB");
        Add(2,"Validar cargos y correos profesionales","Contactos confirmados de mantenimiento, planificación y compras. Revisar vigencia antes de contactar.");
        Add(2,"Identificar referentes técnicos, ingenierías y fabricantes de equipos","Listado priorizado de interlocutores e integradores.");
        Add(2,"Programar visitas con especialistas","Calendario por cuenta y propuesta de valor de ABB.",brand:"ABB");
        Add(3,"Revisar requerimientos de mantenimiento con CMPC","Requerimientos aprobados y próximos pasos acordados con planificación.",true,"Planta Santa Fe");
        Add(3,"Consultar a compras de Arauco sobre homologación y marcas de interés","Requisitos de acceso a la base instalada y responsables de compras.",true,"Planta Nueva Aldea");
        Add(4,"Evaluar medición de calidad de agua y reemplazo de sensores de pH","Aplicaciones y equipos críticos identificados en Horcones.",true,"Planta Arauco I y II (Complejo Horcones)","ABB");
        Add(4,"Revisar calidad de aire, gases y consumo eléctrico","Cuentas con aplicaciones de monitoreo e instrumentación.");
        Add(4,"Identificar aplicaciones de medición en terminales y estanques","Necesidades de nivel y caudal en ENAP.",true,"ENAP Refinerías Biobío y cogeneradora");
        Add(5,"Evaluar portafolio de caudal, densidad y nivel","Oportunidades de Flow-Tronic, Arenal y Drexelbrook por cuenta.");
        Add(5,"Revisar aplicaciones de Fluid.iO, Pulsar y Ramsey","Lista de soluciones priorizadas y siguiente paso.");
        Add(5,"Promover monitoreo de vibraciones","Activos candidatos para monitoreo y contacto técnico.",true,brand:"Shinkawa");
        Add(5,"Evaluar equipos de baja y media tensión","Necesidades eléctricas por cliente.");
        Add(6,"Levantar necesidades de generación térmica en Colbún","Requerimientos y plazos de compra de Santa María.",true,"Complejo Térmico Santa María");
        Add(6,"Revisar necesidades de Central Coronel","Equipos y servicios requeridos por la central.",true,"Central Coronel");
        Add(6,"Priorizar centrales hidroeléctricas de Enel y Colbún","Plan de prospección para Ralco, Pangue, El Toro, Antuco y Angostura.");
        Add(7,"Presentar tableros y gabinetes inteligentes","Necesidad técnica validada con una cuenta prioritaria.",true);
        Add(8,"Seleccionar cuentas foco tras los hitos de 30 y 60 días","Cuentas priorizadas con criterios y próximos pasos.");
        Add(8,"Preparar ofertas para oportunidades detectadas","Ofertas registradas con revisión del objetivo de utilidad superior al 35 %.");
        Add(8,"Gestionar registro de proveedor y homologación","Documentación presentada y estado por cuenta foco.");
        Add(8,"Revisar resultados a 90 días","Ajustes acordados para el plan comercial 2027.");
        Add(9,"Capacitar al equipo en aplicaciones de automatización","Asistencia y contenidos de la capacitación.");
        Add(9,"Identificar proyectos de control y comunicaciones industriales","Necesidades de modernización validadas en terreno.",true);
        Add(10,"Levantar necesidades de soporte y mantenimiento de automatización","Alcance de servicio y necesidades de seguridad industrial acordados.",true);
        Add(10,"Proponer contratos de servicio en cuentas foco","Propuestas de servicio con revisión del objetivo de utilidad superior al 35 %.");
        sheet.Range(1,1,row,11).SetAutoFilter();
    }
}
