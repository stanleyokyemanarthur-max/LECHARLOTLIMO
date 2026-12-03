export const clampPage = (page, pageCount) =>
  Math.min(Math.max(1, page), Math.max(1, pageCount));

export const getPageCount = (itemCount, pageSize) =>
  Math.max(1, Math.ceil(Math.max(0, itemCount) / pageSize));
