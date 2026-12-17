document.querySelectorAll('[data-phone-otp]').forEach(function (row) {
    const phone = row.querySelector('input');
    const button = row.querySelector('[data-send-otp]');

    button.addEventListener('click', async function () {
        if (!phone.reportValidity()) return;

        button.disabled = true;
        let cooldown = false;
        try {
            const response = await fetch('send-phone-otp.jsp', {
                method: 'POST',
                headers: { 'X-Nekodop-Request': 'phone-otp' },
                body: new URLSearchParams({ phone_number: phone.value })
            });
            const result = await response.json();
            cooldown = result.success;
            showToast(result.message, result.success ? 'success' : 'error');
        } catch (error) {
            showToast('Unable to request a verification code. Please try again.', 'error');
        } finally {
            if (cooldown) {
                button.textContent = 'Resend in 60s';
                setTimeout(function () {
                    button.textContent = 'Send OTP';
                    button.disabled = false;
                }, 60000);
            } else {
                button.disabled = false;
            }
        }
    });
});
