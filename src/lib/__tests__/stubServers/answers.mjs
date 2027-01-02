// Answers fixed responses by path; "/" carries the explorer heading.
import { createServer } from "node:http";
const bodies = { "/": "<h1>Fractal Explorer</h1>", "/no-heading": "<h1>Something else</h1>", "/fails": "server error" };
console.log(`pid=${process.pid}`);
createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://stub").pathname;
  response.writeHead(path === "/fails" ? 500 : path in bodies ? 200 : 404, { "content-type": "text/html" });
  response.end(bodies[path] ?? "not found");
}).listen(Number(process.env.PORT), process.env.HOSTNAME);
