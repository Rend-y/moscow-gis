declare module "stream-json" {
  const stream: { parser(options: object): import("node:stream").Transform };
  export default stream;
}
declare module "stream-json/filters/Pick.js" {
  const stream: { pick(options: object): import("node:stream").Transform };
  export default stream;
}
declare module "stream-json/streamers/StreamArray.js" {
  const stream: { streamArray(): import("node:stream").Transform };
  export default stream;
}
