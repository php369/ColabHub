const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'public');
const contentTypes = { '.html': 'text/html; charset=utf-8', '.woff2': 'font/woff2' };

http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.resolve(root, `.${pathname}`);

  if (!file.startsWith(`${path.resolve(root)}${path.sep}`)) {
    response.writeHead(403);
    return response.end();
  }

  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404);
      return response.end('Not found');
    }
    response.writeHead(200, { 'Content-Type': contentTypes[path.extname(file)] || 'application/octet-stream' });
    response.end(data);
  });
}).listen(5175, '127.0.0.1', () => console.log('Font comparison: http://127.0.0.1:5175/font-comparison.html'));
