import socket

HOST = "0.0.0.0"
PORT = 6000

server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)  # TCP socket
server.bind((HOST, PORT))
server.listen(1)  # wait for 1 client
print("[SERVER] Waiting for a client on port", PORT)

conn, addr = server.accept()  # accept the connection
print("[SERVER] Connected to", addr)

data = conn.recv(1024).decode()  # bytes -> text
print("[SERVER] Received:", data)

conn.sendall("Hello from Home Server".encode())  # text -> bytes
print("[SERVER] Reply sent")

conn.close()
server.close()
