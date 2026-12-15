using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using PortalOportunidades.Api.Data;
using PortalOportunidades.Api.Domain;
using PortalOportunidades.Api.Errors;
using PortalOportunidades.Api.Security;
using static PortalOportunidades.Api.Domain.UserRole;

namespace PortalOportunidades.Api.Services;

public static class ActionImportService
{
    const string Mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public static void MapActionImports(this RouteGroupBuilder secured)
    {
        var group=secured.MapGroup("/planes/importar").AllowRoles(Board,CommercialManager,Administrator);
        group.MapGet("/negocios",()=>Results.File(BusinessWorkbook.Template(),Mime,"Plan de Negocios Zona Sur.xlsx"));
        secured.MapGet("/planes/{id:long}/referencias",async(long id,AppDbContext db,CancellationToken ct)=>{
            var json=await db.Plans.Where(p=>p.Id==id).Select(p=>p.BusinessReferences).SingleOrDefaultAsync(ct);
            return json==null?Results.NotFound():Results.Text(json,"application/json");
        }).AllowRoles(Board,CommercialManager,Administrator);
        group.MapGet("/plantilla",()=>Results.File(ActionImportWorkbook.Generate(false),Mime,"Plantilla-plan.xlsx"));
        group.MapGet("/piloto",()=>Results.File(ActionImportWorkbook.Generate(true),Mime,"Zona-Sur-2027.xlsx"));
        group.MapPost("",Import);
    }

    record Row(int Line,string Code,string Initiative,string Title,string Deliverable,DateOnly Due,
        string Priority,bool Visit,string Client,string Plant,string Brand,long[] SellerIds,string[] Sellers);

    static XLWorkbook Read(Stream file)
    {
        using(var archive=new ZipArchive(file,ZipArchiveMode.Read,true)){
            if(archive.Entries.Count>150 || archive.Entries.Sum(e=>e.Length)>16_000_000 ||
                archive.Entries.Any(e=>e.FullName.EndsWith(".bin",StringComparison.OrdinalIgnoreCase)))
                throw new InvalidDataException();
        }
        file.Position=0;
        return new XLWorkbook(file);
    }
    static DateOnly Date(IXLCell cell)
    {
        if(cell.HasFormula)return default;
        if(cell.DataType==XLDataType.DateTime)return DateOnly.FromDateTime(cell.GetDateTime());
        return DateOnly.TryParseExact(cell.GetString().Trim(),["yyyy-MM-dd","dd/MM/yyyy","dd-MM-yyyy"],
            CultureInfo.InvariantCulture,DateTimeStyles.None,out var date)?date:default;
    }
    static bool Headers(IXLWorksheet sheet,string[] expected)=>
        expected.Select((h,i)=>!sheet.Cell(1,i+1).HasFormula && sheet.Cell(1,i+1).GetString().Trim()==h).All(x=>x);

    static async Task<IResult> Import(HttpContext http,AppDbContext db,CancellationToken ct)
    {
        IResult Invalid(string message)=>ApiProblem.Create(400,"invalid_plan_file",message);
        if(!http.Request.HasFormContentType || http.Request.ContentLength>3_000_000)
            return Invalid("Envía un archivo Excel de hasta 2 MB.");
        var form=await http.Request.ReadFormAsync(ct);
        var file=form.Files.GetFile("file");
        if(file==null || file.Length is 0 or >2_000_000 || !file.FileName.EndsWith(".xlsx",StringComparison.OrdinalIgnoreCase))
            return Invalid("Selecciona un archivo .xlsx de hasta 2 MB.");
        using var stream=new MemoryStream();
        await file.CopyToAsync(stream,ct);
        stream.Position=0;
        XLWorkbook workbook;
        try {workbook=Read(stream);}
        catch(Exception e) when(e is not (OperationCanceledException or OutOfMemoryException)){
            return Invalid("No se pudo leer el Excel. Utiliza la plantilla sin macros ni contraseña.");
        }
        using var book=workbook;
        BusinessWorkbook.Reference[]? references=null;
        if(book.Worksheets.Contains("Ideas")){
            try {references=BusinessWorkbook.ConvertSheets(book,file.FileName);}
            catch(InvalidDataException ex){return Invalid(ex.Message);}
        }
        if(!book.TryGetWorksheet("Plan",out var plan) || !book.TryGetWorksheet("Acciones",out var sheet)
            || !Headers(plan,ActionImportWorkbook.PlanHeaders) || !Headers(sheet,ActionImportWorkbook.Headers))
            return Invalid("Usa las hojas Plan y Acciones con los encabezados de la plantilla.");
        var last=sheet.LastRowUsed()?.RowNumber()??1;
        if(last<2 || last>501 || plan.LastRowUsed()?.RowNumber()!=2)
            return Invalid("Incluye un plan en la fila 2 y entre 1 y 500 acciones.");
        if(plan.CellsUsed().Any(c=>c.HasFormula)||sheet.CellsUsed().Any(c=>c.HasFormula))
            return Invalid("Reemplaza las fórmulas por valores antes de importar.");
        string Field(int col)=>plan.Cell(2,col).GetString().Trim();
        var code=Field(1).ToUpperInvariant();
        var name=Field(2);
        var zone=Field(3);
        var objective=Field(4);
        var indicator=Field(5);
        var start=Date(plan.Cell(2,6));
        var end=Date(plan.Cell(2,7));
        var errors=new List<string>();
        var warnings=new List<string>();
        if(references!=null){
            warnings.Add("Cada idea se convierte en una acción. Se proponen 90 días, prioridad media y un resultado editable. Revisa las visitas y asigna vendedores antes de publicar.");
            warnings.Add("Las otras hojas quedan como referencias para gestión. No se crean clientes ni contactos en el directorio.");
        }
        if(new[]{code,name,zone,objective,indicator}.Any(string.IsNullOrWhiteSpace)||code.Length>80)
            errors.Add("Plan, fila 2 · Completa código (hasta 80 caracteres), nombre, zona, objetivo e indicador.");
        if(start==default||end<start)errors.Add("Plan, fila 2 · Revisa las fechas de inicio y término.");
        var users=await ActionPlanEndpoints.Sellers(db).AsNoTracking().Select(u=>new {u.Id,u.Email,u.DisplayName}).ToListAsync(ct);
        var clients=await db.Clients.AsNoTracking().Where(c=>c.IsActive).Select(c=>new {c.BusinessName,c.TradeName}).ToListAsync(ct);
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var rows=new List<Row>();
        for(var i=2;i<=last;i++){
            if(sheet.Row(i).IsEmpty())continue;
            string Value(int col)=>sheet.Cell(i,col).GetString().Trim();
            void Error(string text)=>errors.Add($"Acciones, fila {i} · {text}");
            var key=Value(1).ToUpperInvariant();
            if(key.Length is 0 or >80)Error("Código requerido de hasta 80 caracteres.");
            else if(!seen.Add(key))Error($"Código duplicado {key}.");
            if(Value(2)==""||Value(3)==""||Value(4)=="")Error("Falta iniciativa, acción o resultado esperado.");
            var due=Date(sheet.Cell(i,5));
            if(due==default||due<start||due>end)Error("Fecha límite inválida o fuera del plan.");
            var priority=Value(6).ToLowerInvariant() switch {"alta"=>"Alta","media"=>"Media","baja"=>"Baja",_=>""};
            if(priority=="")Error("Prioridad inválida. Usa Alta, Media o Baja.");
            var visit=Value(7).ToLowerInvariant();
            if(visit is not ("sí" or "si" or "no"))Error("Indica Sí o No en Visita.");
            var emails=Value(8).Split(';',StringSplitOptions.TrimEntries|StringSplitOptions.RemoveEmptyEntries)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            var ids=new List<long>();
            if(emails.Length>1)Error("Usa un solo vendedor por acción.");
            var sellers=new List<string>();
            foreach(var email in emails){
                var matches=users.Where(u=>u.Email.Equals(email,StringComparison.OrdinalIgnoreCase)).ToList();
                if(matches.Count!=1)Error($"Vendedor desconocido, inactivo o ambiguo ({email}).");
                else {ids.Add(matches[0].Id);sellers.Add(matches[0].DisplayName);}
            }
            var client=Value(9);
            if(client!=""){
                var matches=clients.Where(c=>string.Equals(client,c.BusinessName.Trim(),StringComparison.OrdinalIgnoreCase)||
                    string.Equals(client,c.TradeName?.Trim(),StringComparison.OrdinalIgnoreCase)).ToList();
                if(matches.Count!=1)Error("Cliente desconocido o ambiguo. Usa la razón social registrada.");
                else client=matches[0].BusinessName;
            }
            rows.Add(new(i,key,Value(2),Value(3),Value(4),due,priority,visit!="no",client,Value(10),Value(11),ids.ToArray(),sellers.ToArray()));
        }
        if(rows.Count==0)errors.Add("La hoja Acciones está vacía.");
        foreach(var group in rows.Where(r=>r.Plant!="").GroupBy(r=>r.Plant,StringComparer.OrdinalIgnoreCase)){
            var missing=group.Where(r=>r.Client=="").ToList();
            if(group.Where(r=>r.Client!="").Select(r=>r.Client).Distinct(StringComparer.OrdinalIgnoreCase).Count()>1)
                foreach(var r in missing)errors.Add($"Acciones, fila {r.Line} · Planta ambigua. Indica el cliente de {group.Key}.");
        }
        var unassigned=rows.Count(r=>r.SellerIds.Length==0);
        if(unassigned>0)warnings.Add($"{unassigned} acciones sin vendedor. Asigna responsables en el borrador antes de publicar.");
        var general=rows.Count(r=>r.Visit && r.Client=="");
        if(general>0)warnings.Add($"{general} acciones de visita sin cliente. Selecciona un cliente de la cartera de cada vendedor antes de publicar.");
        var signature=new {code,name,zone,objective,indicator,start,end,rows=rows.OrderBy(r=>r.Code,StringComparer.Ordinal)
            .Select(r=>new {r.Code,r.Initiative,r.Title,r.Deliverable,r.Due,r.Priority,r.Visit,r.Client,r.Plant,r.Brand,ids=r.SellerIds.Order()})};
        var digest=Convert.ToHexString(SHA256.HashData(references==null
            ?JsonSerializer.SerializeToUtf8Bytes(signature)
            :JsonSerializer.SerializeToUtf8Bytes(new {code,references,ideas=rows.Select(r=>r.Title)})));
        var previous=await db.Plans.AsNoTracking().Where(p=>p.ImportCode==code).Select(p=>new{p.Id,p.ImportDigest}).SingleOrDefaultAsync(ct);
        var token=form["token"].ToString();
        IResult Conflict()=>ApiProblem.Create(409,"plan_changed","El archivo o el código del plan cambió. Valida el archivo nuevamente.");
        if(token!="" && (token!=digest||errors.Count>0))return Conflict();
        if(previous!=null && previous.ImportDigest!=digest)errors.Add("Código de plan ya utilizado. Edita el plan existente o utiliza un código nuevo.");
        if(token=="")return Results.Ok(new {code,name,zone,objective,indicator,start,end,rows,errors,warnings,
            references=references?.Select(r=>new{r.Name,count=r.Rows.Count}),
            token=errors.Count==0?digest:null,existingId=previous?.Id});
        if(errors.Count>0)return Conflict();
        if(previous!=null)return Results.Ok(new {id=previous.Id,repeated=true});
        var draft=new CommercialPlan{ImportCode=code,ImportDigest=digest,Name=name,Zone=zone,Objective=objective,
            BusinessReferences=references==null?null:JsonSerializer.Serialize(references,new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            Indicator=indicator,Start=start,End=end,CreatedById=http.Actor().Id};
        foreach(var group in rows.GroupBy(r=>r.Initiative,StringComparer.OrdinalIgnoreCase)){
            draft.Initiatives.Add(new PlanInitiative{Name=group.Key,Actions=group.Select(r=>new PlanAction{
                SourceKey=r.Code,Title=r.Title,Deliverable=r.Deliverable,Due=r.Due,Priority=r.Priority,RequiresVisit=r.Visit,
                Client=r.Client,Plant=r.Plant,Brand=r.Brand,Assignments=r.SellerIds.Select(id=>new PlanAssignment{SellerId=id}).ToList()
            }).ToList()});
        }
        db.Plans.Add(draft);
        try {await db.SaveChangesAsync(ct);}
        catch(DbUpdateException e) when(e.InnerException is Npgsql.PostgresException {SqlState:"23505"}){
            return Conflict();
        }
        return Results.Ok(new {id=draft.Id,repeated=false});
    }
}
