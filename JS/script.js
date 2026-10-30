document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('rightSidebar');
    const toggleButton = document.getElementById('sidebarToggle');
    const overlay = document.getElementById('overlay');

    function toggleMenu() {
        sidebar.classList.toggle('open');
        overlay.classList.toggle('active');
    }

    toggleButton.addEventListener('click', toggleMenu);
    overlay.addEventListener('click', toggleMenu);
});