<%@ include file="WEB-INF/phone-otp.jspf" %>
<%@ page contentType="application/json;charset=UTF-8" import="org.json.JSONObject, org.json.JSONException, java.sql.*, utils.DBConnection, java.io.BufferedReader, java.util.Objects" %><%
    String userId = (String) session.getAttribute("userId");
    JSONObject res = new JSONObject();
    res.put("success", false);
    if (!"POST".equals(request.getMethod())) {
        response.setStatus(405);
        response.setHeader("Allow", "POST");
        res.put("error", "Use POST to update your profile.");
    } else if (userId == null) {
        response.setStatus(401);
        res.put("error", "Log in to update your profile.");
    } else {
        request.setCharacterEncoding("UTF-8");
        try {
            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = request.getReader()) {
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
            }

            JSONObject json = new JSONObject(body.toString());
            String name = json.getString("name");
            String email = json.getString("email");
            String profilePicture = json.getString("profilePicture");
            String phone = normalizePhone(json.optString("phoneNumber", ""));
            if (phone == null) {
                res.put("error", "Enter a valid Bangladeshi mobile number.");
            } else {
                try (Connection conn = DBConnection.getConnection()) {
                    conn.setAutoCommit(false);
                    try {
                        String storedPhone;
                        // Lock the row so another session cannot change the phone between this check and the update.
                        try (PreparedStatement select = conn.prepareStatement("SELECT phone_number FROM users WHERE id=? FOR UPDATE")) {
                            select.setString(1, userId);
                            try (ResultSet rs = select.executeQuery()) {
                                if (!rs.next()) {
                                    conn.rollback();
                                    res.put("error", "No user updated.");
                                    out.print(res.toString());
                                    return;
                                }
                                storedPhone = rs.getString("phone_number");
                            }
                        }

                        boolean phoneChanged = !Objects.equals(phone, normalizePhone(storedPhone));
                        String error = phoneChanged ? verifyPhoneOtp(session, userId, phone,
                            json.optString("phoneOtp", "")) : null;
                        if (error != null) {
                            conn.rollback();
                            res.put("error", error);
                        } else {
                            String phoneToSave = phoneChanged ? phone.substring(2) : storedPhone;
                            try (PreparedStatement update = conn.prepareStatement(
                                "UPDATE users SET name=?, email=?, phone_number=?, profile_picture=? WHERE id=?")) {
                                update.setString(1, name);
                                update.setString(2, email);
                                update.setString(3, phoneToSave);
                                update.setString(4, profilePicture);
                                update.setString(5, userId);
                                update.executeUpdate();
                            }
                            conn.commit();
                            session.setAttribute("userName", name);
                            session.setAttribute("userEmail", email);
                            session.setAttribute("userPhone", phoneToSave);
                            session.setAttribute("userProfilePicture", profilePicture);
                            res.put("success", true);
                        }
                    } catch (SQLException | RuntimeException e) {
                        conn.rollback();
                        throw e;
                    }
                }
            }
        } catch (JSONException e) {
            response.setStatus(400);
            res.put("error", "Invalid profile details.");
        } catch (SQLException e) {
            application.log("Profile update failed with SQL error " + e.getErrorCode());
            res.put("error", "Unable to update your profile. Please try again.");
        }
    }
    out.print(res.toString());
%>
