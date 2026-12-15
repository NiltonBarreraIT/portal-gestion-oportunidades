using ClosedXML.Excel;
using System.Text.Json;
using System.Security.Cryptography;

namespace PortalOportunidades.Api.Services;

internal static class BusinessWorkbook
{
    internal record Reference(string Name,string[] Headers,List<string[]> Rows,List<string> Notes);
    static readonly string[] Plants=["Sector","Planta / instalación","Dueño","Comuna","Provincia / región","Tipo / capacidad",
        "Sitio web (información del proceso)","Oportunidad de instrumentación (típica, a validar)","Prioridad"];
    static readonly string[] Contacts=["Planta","Cargo","Nombre (perfil público)","Área","Vigencia según fuente","Fuente","Tipo de contacto"];
    static readonly string[] Brands=["Marca","Industria","Solución / producto","Aplicación o caso","Tipo","Enlace"];

    public static byte[] Template()
    {
        using var book=new XLWorkbook();
        var ideas=book.AddWorksheet("Ideas");
        ideas.Column(1).Width=100;
        ideas.Cell("A1").CreateComment().AddText("Una idea por fila, desde A1, sin encabezado.");
        void Add(string name,string[] headers,int start)
        {
            var sheet=book.AddWorksheet(name);
            sheet.SheetView.FreezeRows(start);
            for(int i=0;i<headers.Length;i++){
                var col=start+i;
                sheet.Column(col).Width=32;
                var cell=sheet.Cell(start,col);
                cell.Value=headers[i];
                cell.Style.Fill.BackgroundColor=XLColor.FromHtml("#13594D");
                cell.Style.Font.FontColor=XLColor.White;
                cell.Style.Font.Bold=true;
                cell.Style.Alignment.WrapText=true;
            }
            sheet.Row(start).Height=42;
        }
        Add("Plantas",Plants,1);
        Add("Contactos",Contacts,1);
        Add("Aplicaciones por marca",Brands,2);
        using var output=new MemoryStream();
        book.SaveAs(output);
        return output.ToArray();
    }

    static Reference Table(IXLWorksheet sheet,string[] expected,int start)
    {
        string Value(int line,int column){
            var cell=sheet.Cell(line,column);
            var text=cell.GetString().Trim();
            if(cell.HasHyperlink && cell.GetHyperlink().ExternalAddress is {IsAbsoluteUri:true} url &&
                url.Scheme is "http" or "https")return url.AbsoluteUri;
            return text;
        }
        var headers=Enumerable.Range(start,expected.Length).Select(i=>Value(start,i)).ToArray();
        if(!headers[0].Equals(expected[0],StringComparison.OrdinalIgnoreCase) || headers.Any(string.IsNullOrWhiteSpace))
            throw new InvalidDataException($"Revisa los encabezados de {sheet.Name} en la fila {start}.");
        var result=new Reference(sheet.Name,headers,[],[]);
        bool notes=false;
        foreach(var row in sheet.RowsUsed().Where(r=>r.RowNumber()>start)){
            var data=Enumerable.Range(start,headers.Length).Select(i=>Value(row.RowNumber(),i)).ToArray();
            if(data.All(string.IsNullOrWhiteSpace))continue;
            if(data[0].StartsWith("Notas por marca",StringComparison.OrdinalIgnoreCase))notes=true;
            if(notes||data[0].StartsWith("Nota:",StringComparison.OrdinalIgnoreCase))
                result.Notes.Add(string.Join(" · ",data.Where(v=>v!="")));
            else result.Rows.Add(data);
        }
        return result;
    }

    public static Reference[] ConvertSheets(XLWorkbook book,string filename)
    {
        if(!book.TryGetWorksheet("Ideas",out var ideas)||!book.TryGetWorksheet("Plantas",out var plants)
            ||!book.TryGetWorksheet("Contactos",out var contacts)||!book.TryGetWorksheet("Aplicaciones por marca",out var brands)
            ||book.Worksheets.Contains("Plan")||book.Worksheets.Contains("Acciones"))
            throw new InvalidDataException("Usa Ideas, Plantas, Contactos y Aplicaciones por marca, o la plantilla Plan y Acciones.");
        foreach(var sheet in new[]{ideas,plants,contacts,brands}){
            if(sheet.LastRowUsed()?.RowNumber()>5000||sheet.CellsUsed().Any(c=>c.HasFormula))
                throw new InvalidDataException($"Revisa {sheet.Name}. Usa hasta 5.000 filas y valores sin fórmulas.");
        }
        var refs=new[]{Table(plants,Plants,1),Table(contacts,Contacts,1),Table(brands,Brands,2)};
        var titles=ideas.Column(1).CellsUsed().Select(c=>(line:c.Address.RowNumber,title:c.GetString().Trim()))
            .Where(r=>r.title!=""&&!(r.line==1&&r.title.Equals("Ideas",StringComparison.OrdinalIgnoreCase))).ToList();
        if(titles.Count is 0 or >500)throw new InvalidDataException("Escribe entre 1 y 500 ideas en la columna A de Ideas.");
        var name=Path.GetFileNameWithoutExtension(filename).Trim();
        var pos=name.IndexOf("Zona ",StringComparison.OrdinalIgnoreCase);
        var zone=pos>=0?name[(pos+5)..].Trim():"Por definir";
        var digest=Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new{zone,ideas=titles.Select(t=>t.title),refs})));
        var start=DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTimeOffset.UtcNow,"America/Santiago").Date);
        var plan=book.AddWorksheet("Plan");
        var actions=book.AddWorksheet("Acciones");
        void Write(IXLWorksheet sheet,int row,string[] fields){
            for(var i=0;i<fields.Length;i++)sheet.Cell(row,i+1).Value=fields[i];
        }
        Write(plan,1,ActionImportWorkbook.PlanHeaders);
        Write(actions,1,ActionImportWorkbook.Headers);
        Write(plan,2,["NEG-"+digest[..12],name,zone,"Desarrollar las ideas comerciales de la zona",
            "Porcentaje de asignaciones aprobadas",start.ToString("yyyy-MM-dd"),start.AddDays(90).ToString("yyyy-MM-dd")]);
        int index=1;
        foreach(var (line,title) in titles){
            var visit=title.Contains("realizar visitas",StringComparison.OrdinalIgnoreCase)
                ||title.StartsWith("Generar reunion",StringComparison.OrdinalIgnoreCase);
            Write(actions,++index,[$"IDEA-{line:000}","Ideas comerciales",title,"Registrar hallazgos y próximos pasos",
                start.AddDays(90).ToString("yyyy-MM-dd"),"Media",visit?"Sí":"No"]);
        }
        return refs;
    }
}
