import socket

SERVER_IP = "192.168.1.10"  # address of the Home Server
PORT = 6000

client = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
client.connect((SERVER_IP, PORT))  # connect to the server
print("[CLIENT] Connected to server")

client.sendall("Hello from PC1".encode())
print("[CLIENT] Message sent")

reply = client.recv(1024).decode()  # receive the reply
print("[CLIENT] Server replied:", reply)

client.close()
