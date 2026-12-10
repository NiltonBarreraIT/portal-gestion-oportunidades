namespace PortalOportunidades.Api.Contracts;

public sealed record AddCommentRequest(string Text);
public sealed record AddBoardTaskRequest(string Description, DateTimeOffset? DueAt = null);
