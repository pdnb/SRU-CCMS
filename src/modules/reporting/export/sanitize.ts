/** Control characters are not allowed in XML and draw as noise in PDF. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g;

export const printable = (value: string): string => value.replace(CONTROL, "");
