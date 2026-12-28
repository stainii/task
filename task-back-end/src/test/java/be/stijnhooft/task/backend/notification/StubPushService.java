package be.stijnhooft.task.backend.notification;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Collectors;

/// A push service in twenty lines: it accepts anything, remembers what it was sent, and can be
/// told to answer with a status instead.
final class StubPushService {

    record Received(String path, Map<String, String> headers, byte[] body) {
    }

    private final HttpServer server;
    final List<Received> received = new CopyOnWriteArrayList<>();
    private volatile int status = 201;

    StubPushService() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/push/", this::handle);
        server.start();
    }

    private void handle(HttpExchange exchange) throws IOException {
        var body = exchange.getRequestBody().readAllBytes();
        var headers = exchange.getRequestHeaders().entrySet().stream()
                .collect(Collectors.toMap(Map.Entry::getKey, entry -> entry.getValue().getFirst()));
        received.add(new Received(exchange.getRequestURI().getPath(), headers, body));
        exchange.sendResponseHeaders(status, -1);
        exchange.close();
    }

    void answerWith(int status) {
        this.status = status;
    }

    String endpointFor(String id) {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/push/" + id;
    }

    void stop() {
        server.stop(0);
    }
}
