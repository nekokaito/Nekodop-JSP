<%@ page contentType="application/json;charset=UTF-8"
    import="org.json.JSONObject, java.io.IOException, java.net.URI, java.net.URLEncoder, java.net.http.*, java.nio.charset.StandardCharsets, java.security.SecureRandom, java.time.Duration, java.util.*" %>

<%@ include file="WEB-INF/phone-otp.jspf" %>

<%!
    // true = Console OTP
    // false = Real SMS
    private static final boolean CONSOLE_MODE = true;

    private static final long COOLDOWN = 60_000;
    private static final long REQUEST_WINDOW = 900_000;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final Map<String, RequestWindow> phones = new HashMap<>();
    private final Map<String, RequestWindow> ips = new HashMap<>();

    private long nextCleanup;

    private static final class RequestWindow {
        long expiresAt;
        long lastRequest;
        int count;
    }

    private String sendCode(HttpSession session, String number, String ip) {

        String phone = normalizePhone(number);

        if (phone == null)
            return "Enter a valid Bangladeshi mobile number.";

        String code;
        String userId;
        long requestResendAt;

        synchronized (session) {

            long now = System.currentTimeMillis();

            Long resendAt = (Long) session.getAttribute("otp.resendAt");

            if (resendAt != null && now < resendAt)
                return "Wait 60 seconds before requesting another code.";

            String limitError = reserveRequest(phone, ip, now);

            if (limitError != null)
                return limitError;

            userId = (String) session.getAttribute("userId");

            do {
                code = String.format(
                    Locale.ROOT,
                    "%06d",
                    RANDOM.nextInt(1_000_000)
                );
            } while (code.equals(session.getAttribute("otp.code")));

            session.removeAttribute("otp.expiresAt");

            requestResendAt = now + COOLDOWN;

            session.setAttribute("otp.resendAt", requestResendAt);
        }

        try {

            sendSms(phone, code);

        } catch (IOException e) {

            System.err.println("Nekodop OTP: " + e.getMessage());

            return "Unable to send a verification code. Try again in 60 seconds.";

        } catch (InterruptedException e) {

            Thread.currentThread().interrupt();

            return "Unable to send a verification code. Try again in 60 seconds.";
        }

        synchronized (session) {

            if (!Objects.equals(
                    requestResendAt,
                    session.getAttribute("otp.resendAt"))) {

                return "A newer code was requested. Use the most recent code.";
            }

            session.setAttribute("otp.phone", phone);
            session.setAttribute("otp.userId", userId);
            session.setAttribute("otp.code", code);
            session.setAttribute("otp.attempts", 0);

            session.setAttribute(
                "otp.expiresAt",
                System.currentTimeMillis() + 300_000
            );
        }

        return null;
    }

    private synchronized String reserveRequest(
            String phone, String ip, long now) {

        if (now >= nextCleanup) {

            phones.values().removeIf(window ->
                now >= window.expiresAt &&
                now >= window.lastRequest + COOLDOWN
            );

            ips.values().removeIf(window ->
                now >= window.expiresAt
            );

            nextCleanup = now + COOLDOWN;
        }

        RequestWindow phoneWindow =
            activeWindow(phones.get(phone), now);

        RequestWindow ipWindow =
            activeWindow(ips.get(ip), now);

        if (now < phoneWindow.lastRequest + COOLDOWN) {
            return "Wait 60 seconds before requesting another code.";
        }

        if (phoneWindow.count >= 3 ||
            ipWindow.count >= 10 ||
            phones.size() >= 10_000 ||
            ips.size() >= 10_000) {

            return "Too many code requests. Try again in 15 minutes.";
        }

        phoneWindow.count++;
        ipWindow.count++;

        phoneWindow.lastRequest = now;

        phones.put(phone, phoneWindow);
        ips.put(ip, ipWindow);

        return null;
    }

    private static RequestWindow activeWindow(
            RequestWindow window, long now) {

        if (window != null && now < window.expiresAt)
            return window;

        RequestWindow fresh = new RequestWindow();

        fresh.expiresAt = now + REQUEST_WINDOW;

        fresh.lastRequest = window == null
            ? now - COOLDOWN
            : window.lastRequest;

        return fresh;
    }

    private static void sendSms(String phone, String code)
            throws IOException, InterruptedException {

        // Console mode: no real SMS is sent.
        if (CONSOLE_MODE) {

            System.err.println("==============================");
            System.err.println("NEKODOP DEVELOPMENT OTP");
            System.err.println("OTP: " + code);
            System.err.println("Valid for: 5 minutes");
            System.err.println("==============================");

            //return;
        }

        // Live BulkSMSBD mode
        String key = System.getenv("BULKSMSBD_API_KEY");
        String senderId = System.getenv("BULKSMSBD_SENDER_ID");

        String message =
            "Your Nekodop verification code is " + code +
            ". Valid for 5 minutes. Do not share this code.";

        String body =
            "api_key=" + encode(key) +
            "&senderid=" + encode(senderId) +
            "&type=text&number=" + encode(phone) +
            "&message=" + encode(message);

        HttpRequest request = HttpRequest.newBuilder(
                URI.create("https://bulksmsbd.net/api/smsapi"))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("Accept", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build();

        HttpResponse<String> response;

        try {

            response = SmsClient.HTTP.send(
                request,
                HttpResponse.BodyHandlers.ofString()
            );

        } catch (IOException e) {

            throw new IOException("BulkSMSBD connection failed.");
        }

        verifySmsResponse(
            response.statusCode(),
            response.body()
        );
    }

    static void verifySmsResponse(int httpStatus, String body)
            throws IOException {

        if (httpStatus / 100 != 2) {
            throw new IOException(
                "BulkSMSBD HTTP status " + httpStatus
            );
        }

        int codeReceived;

        try {

            codeReceived =
                new JSONObject(body).getInt("response_code");

        } catch (org.json.JSONException e) {

            throw new IOException(
                "BulkSMSBD returned an invalid response."
            );
        }

        if (codeReceived != 202) {

            throw new IOException(
                "BulkSMSBD rejected the SMS with code " + codeReceived
            );
        }
    }

    private static String encode(String value) {

        return URLEncoder.encode(
            value,
            StandardCharsets.UTF_8
        );
    }

    private static boolean smsConfigured() {

        String key = System.getenv("BULKSMSBD_API_KEY");
        String senderId = System.getenv("BULKSMSBD_SENDER_ID");

        return key != null &&
               !key.isBlank() &&
               senderId != null &&
               !senderId.isBlank();
    }

    private static final class SmsClient {

        static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    }

%><%

    response.setHeader("Cache-Control", "no-store");

    JSONObject result = new JSONObject();

    String error;

    if (!"POST".equals(request.getMethod())) {

        response.setStatus(405);
        response.setHeader("Allow", "POST");

        error = "Use POST to request a code.";

    } else if (!"phone-otp".equals(
            request.getHeader("X-Nekodop-Request"))) {

        response.setStatus(403);

        error = "Invalid verification request.";
        //!CONSOLE_MODE &&
    } else if (!smsConfigured()) {

        response.setStatus(503);

        error = "SMS verification is not configured on this server.";

    } else {

        error = sendCode(
            session,
            request.getParameter("phone_number"),
            request.getRemoteAddr()
        );
    }

    result.put("success", error == null);

    result.put(
        "message",
        error == null ? "Verification code sent." : error
    );

    out.print(result.toString());

%>