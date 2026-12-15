import socket, ssl

ctx = ssl.create_default_context(cafile="/certs/cert.pem")  # trust our home-server cert

raw = socket.create_connection(("192.168.1.10", 6443))
client = ctx.wrap_socket(raw, server_hostname="home-server")
print("[TLS CLIENT] Connected |", client.version(), client.cipher()[0])
client.sendall("Hello from PC1".encode())
print("[TLS CLIENT] Message sent (encrypted)")
print("[TLS CLIENT] Server replied:", client.recv(1024).decode())
client.close()
