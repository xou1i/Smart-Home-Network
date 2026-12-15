"""Bonus: the same Task 3 exchange, but encrypted with TLS (port 6443).
Compare in Wireshark: port 6000 shows 'Hello from PC1' in plain text,
port 6443 shows only 'Application Data' (ciphertext)."""
import socket, ssl

ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
ctx.load_cert_chain("/certs/cert.pem", "/certs/key.pem")

server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
server.bind(("0.0.0.0", 6443))
server.listen(1)
print("[TLS SERVER] Waiting for a client on port 6443")

raw, addr = server.accept()
conn = ctx.wrap_socket(raw, server_side=True)
print("[TLS SERVER] Connected to", addr, "|", conn.version(), conn.cipher()[0])
print("[TLS SERVER] Received:", conn.recv(1024).decode())
conn.sendall("Hello from Home Server (encrypted)".encode())
print("[TLS SERVER] Reply sent")
conn.close()
server.close()
