// Saving a file to the device: from memory, or from the server's address (a plain download, which the browser
// streams to disk). The link is in the page while clicked (some browsers need that) and a memory URL is let go a
// little later (at once, some browsers have not read it yet).
export const download = (from: Blob | string, name: string) => {
  const a = document.createElement("a");
  a.href = typeof from === "string" ? from : URL.createObjectURL(from);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  if (typeof from !== "string") setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};
