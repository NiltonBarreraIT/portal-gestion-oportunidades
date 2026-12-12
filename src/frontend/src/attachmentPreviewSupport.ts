export const canPreviewAttachment = (contentType: string) =>
  contentType === "application/pdf" || contentType.startsWith("image/");
