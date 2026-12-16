<%@ page import="java.sql.*, utils.DBConnection" %>
<%@ page contentType="application/json;charset=UTF-8" language="java" %>
<%
    if (!"POST".equals(request.getMethod())) {
        response.setHeader("Allow", "POST");
        response.setStatus(405);
        out.print("{\"success\": false, \"message\": \"Use POST to delete a cat post.\"}");
        return;
    }

    String userId = (String) session.getAttribute("userId");
    boolean isAdmin = "admin".equals(session.getAttribute("userRole"));
    // Profile deletion is limited to the user's own posts.
    boolean ownPost = "true".equals(request.getParameter("ownPost"));
    if (userId == null || (!isAdmin && !ownPost)
            || !"XMLHttpRequest".equals(request.getHeader("X-Requested-With"))) {
        response.setStatus(403);
        out.print("{\"success\": false, \"message\": \"You cannot delete this cat post.\"}");
        return;
    }

    String catId = request.getParameter("id");
    if (catId == null || catId.trim().isEmpty()) {
        response.setStatus(400);
        out.print("{\"success\": false, \"message\": \"Cat ID is required.\"}");
        return;
    }

    String sql = "DELETE FROM cats WHERE id = ?";
    if (ownPost) sql += " AND cat_owner_id = ?";
    try (Connection conn = DBConnection.getConnection();
         PreparedStatement ps = conn.prepareStatement(sql)) {
        ps.setString(1, catId);
        if (ownPost) ps.setString(2, userId);

        if (ps.executeUpdate() > 0) {
            out.print("{\"success\": true}");
        } else {
            response.setStatus(404);
            out.print("{\"success\": false, \"message\": \"Cat post not found.\"}");
        }
    } catch (SQLException e) {
        application.log("Could not delete cat post (SQL error " + e.getErrorCode() + ")");
        response.setStatus(500);
        out.print("{\"success\": false, \"message\": \"Could not delete the cat post.\"}");
    }
%>
