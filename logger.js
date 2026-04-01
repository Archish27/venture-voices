const isDev = process.env.NODE_ENV !== "production";

function fmt(level, msg, extra) {
  const ts = new Date().toISOString();
  const base = `[${ts}] [${level}] ${msg}`;
  return extra ? `${base} ${extra}` : base;
}

export const logger = {
  info: (msg, extra) => console.log(fmt("INFO ", msg, extra)),
  error: (msg, extra) => console.error(fmt("ERROR", msg, extra)),
  debug: (msg, extra) => isDev && console.log(fmt("DEBUG", msg, extra)),
};
