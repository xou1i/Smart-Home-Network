FROM alpine:3.20
RUN apk add --no-cache python3 iproute2 iproute2-tc iputils tcpdump dnsmasq openssl bash \
 && mkdir -p /certs \
 && openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
      -keyout /certs/key.pem -out /certs/cert.pem -subj "/CN=home-server"
COPY docker/node.sh docker/udhcpc.sh /usr/local/bin/
RUN sed -i 's/\r$//' /usr/local/bin/*.sh && chmod +x /usr/local/bin/*.sh
WORKDIR /app
CMD ["/usr/local/bin/node.sh"]
