const hamburger = document.querySelector(".hamburger");
const navLinks = document.getElementById(hamburger.getAttribute("aria-controls"));

function setMenuOpen(isOpen) {
  hamburger.classList.toggle("active", isOpen);
  navLinks.classList.toggle("active", isOpen);
  hamburger.setAttribute("aria-expanded", String(isOpen));
}

hamburger.addEventListener("click", () => {
  setMenuOpen(!navLinks.classList.contains("active"));
});

navLinks.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    setMenuOpen(false);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navLinks.classList.contains("active")) {
    setMenuOpen(false);
    hamburger.focus();
  }
});
