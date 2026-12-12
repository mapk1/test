document.addEventListener('DOMContentLoaded', () => {
    // --- 1. CEK DUKUNGAN BROWSER ---
    if (!navigator.bluetooth) {
        document.getElementById('browser-alert').style.display = 'flex';
        document.getElementById('connect-btn').disabled = true;
        document.getElementById('status-text').textContent = 'Bluetooth Tidak Didukung';
        document.getElementById('status-text').style.color = '#ff4444';
    }

    // --- 2. ELEMEN UI ---
    const menuBtn = document.getElementById('menu-btn');
    const closeBtn = document.getElementById('close-btn');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('overlay');
    const toastEl = document.getElementById('toast');
    
    const connectBtn = document.getElementById('connect-btn');
    const printBtn = document.getElementById('print-btn');
    const btnReconnect = document.getElementById('btn-reconnect');
    const statusText = document.getElementById('status-text');
    const statusDot = document.getElementById('status-dot');
    const printText = document.getElementById('print-text');

    // Settings Elements
    const settingsModal = document.getElementById('settings-modal');
    const closeSettings = document.getElementById('close-settings');
    const saveSettings = document.getElementById('save-settings');
    const inputService = document.getElementById('custom-service-uuid');
    const inputChar = document.getElementById('custom-char-uuid');
    const paperSize = document.getElementById('paper-size');

    // --- 3. FUNGSI UI DASAR ---
    function showToast(message, duration = 3000) {
        toastEl.textContent = message;
        toastEl.classList.add('show');
        setTimeout(() => toastEl.classList.remove('show'), duration);
    }

    menuBtn.addEventListener('click', () => { sidebar.classList.add('active'); overlay.classList.add('active'); });
    closeBtn.addEventListener('click', () => { sidebar.classList.remove('active'); overlay.classList.remove('active'); });
    overlay.addEventListener('click', () => { sidebar.classList.remove('active'); overlay.classList.remove('active'); });

    function openSettings() {
        settingsModal.classList.add('active');
        inputService.value = localStorage.getItem('uuid_service') || '';
        inputChar.value = localStorage.getItem('uuid_char') || '';
        paperSize.value = localStorage.getItem('paper_size') || '58';
    }
    
    document.getElementById('nav-settings').addEventListener('click', (e) => { e.preventDefault(); openSettings(); sidebar.classList.remove('active'); overlay.classList.remove('active'); });
    document.getElementById('grid-settings').addEventListener('click', openSettings);
    closeSettings.addEventListener('click', () => settingsModal.classList.remove('active'));

    saveSettings.addEventListener('click', () => {
        localStorage.setItem('uuid_service', inputService.value.trim());
        localStorage.setItem('uuid_char', inputChar.value.trim());
        localStorage.setItem('paper_size', paperSize.value);
        showToast('Pengaturan Disimpan!');
        settingsModal.classList.remove('active');
    });

    // --- 4. LOGIKA BLUETOOTH ---
    let bluetoothDevice = null;
    let bluetoothCharacteristic = null;
    
    let SERVICE_UUID = '000018f0-0000-1000-8000-00805f9b34fb';
    let CHAR_UUID = '00002af1-0000-1000-8000-00805f9b34fb';
    const FALLBACK_SERVICE = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
    const FALLBACK_CHAR = 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f';

    const customService = localStorage.getItem('uuid_service');
    const customChar = localStorage.getItem('uuid_char');
    if (customService) SERVICE_UUID = customService;
    if (customChar) CHAR_UUID = customChar;

    function updateConnectionUI(isConnected, deviceName = '') {
        if (isConnected) {
            statusText.textContent = `Terhubung: ${deviceName}`;
            statusDot.className = 'dot online';
            connectBtn.innerHTML = '<i class="fas fa-bluetooth-b"></i> Putuskan';
            connectBtn.style.background = '#ff4444';
            printBtn.disabled = false;
            btnReconnect.style.display = 'none';
        } else {
            statusText.textContent = 'Printer Terputus';
            statusDot.className = 'dot offline';
            connectBtn.innerHTML = '<i class="fas fa-bluetooth"></i> Hubungkan';
            connectBtn.style.background = 'var(--primary-grad)';
            printBtn.disabled = true;
            btnReconnect.style.display = 'block'; 
        }
    }

    async function connectPrinter(device = null) {
        if (!navigator.bluetooth) return showToast('Browser tidak mendukung Bluetooth!');

        try {
            if (!device) {
                showToast('Mencari printer...');
                device = await navigator.bluetooth.requestDevice({
                    acceptAllDevices: true,
                    optionalServices: [SERVICE_UUID, FALLBACK_SERVICE]
                });
                localStorage.setItem('last_printer_id', device.id);
                localStorage.setItem('last_printer_name', device.name || 'Printer');
            }

            showToast('Menghubungkan...');
            const server = await device.gatt.connect();
            
            let service, characteristic;
            try {
                service = await server.getPrimaryService(SERVICE_UUID);
                characteristic = await service.getCharacteristic(CHAR_UUID);
            } catch (e) {
                service = await server.getPrimaryService(FALLBACK_SERVICE);
                characteristic = await service.getCharacteristic(FALLBACK_CHAR);
            }

            bluetoothDevice = device;
            bluetoothCharacteristic = characteristic;
            updateConnectionUI(true, device.name || 'Printer');

            device.addEventListener('gattserverdisconnected', () => {
                updateConnectionUI(false);
                showToast('Koneksi terputus!');
            });

        } catch (error) {
            console.error(error);
            showToast('Gagal: ' + error.message);
            updateConnectionUI(false);
        }
    }

    connectBtn.addEventListener('click', async () => {
        if (bluetoothDevice && bluetoothDevice.gatt.connected) {
            bluetoothDevice.gatt.disconnect();
            localStorage.removeItem('last_printer_id'); 
            updateConnectionUI(false);
        } else {
            await connectPrinter();
        }
    });

    async function autoReconnect() {
        if (!navigator.bluetooth) return;
        const lastPrinterId = localStorage.getItem('last_printer_id');
        if (lastPrinterId) {
            try {
                const devices = await navigator.bluetooth.getDevices();
                const savedDevice = devices.find(d => d.id === lastPrinterId);
                if (savedDevice) {
                    await connectPrinter(savedDevice);
                } else {
                    updateConnectionUI(false);
                }
            } catch (e) {
                updateConnectionUI(false);
            }
        } else {
            updateConnectionUI(false);
        }
    }

    if (navigator.bluetooth) autoReconnect();
    btnReconnect.addEventListener('click', autoReconnect);

    // --- 5. FUNGSI CETAK STRUK (SUPER AMAN) ---
    printBtn.addEventListener('click', async () => {
        if (!bluetoothCharacteristic) return showToast('Printer belum terhubung!');
        
        const text = printText.value;
        if (!text) return showToast('Teks kosong!');

        try {
            printBtn.disabled = true;
            printBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Mencetak...';
            connectBtn.disabled = true; // Cegah tombol putus saat mencetak

            const encoder = new TextEncoder();
            const ESC = 0x1B;
            const LF = 0x0A;

            // 1. Kirim perintah Inisialisasi (ESC @)
            await bluetoothCharacteristic.writeValue(new Uint8Array([ESC, 0x40]));
            await new Promise(r => setTimeout(r, 100)); // Jeda 100ms

            // 2. Pecah teks menjadi baris-baris
            const lines = text.split('\n');

            // 3. Kirim baris demi baris
            for (let i = 0; i < lines.length; i++) {
                // Tambahkan Line Feed (Enter) di akhir setiap baris
                const lineData = encoder.encode(lines[i] + '\n');
                
                // Kirim baris ini
                await bluetoothCharacteristic.writeValue(lineData);
                
                // Jeda antar baris (Sangat penting untuk printer murah)
                // 50ms = 0.05 detik. Jika masih error, naikkan jadi 100.
                await new Promise(r => setTimeout(r, 50)); 
            }

            // 4. Tarik kertas ke bawah (4 baris kosong) agar mudah disobek
            const feedData = encoder.encode('\n\n\n\n');
            await bluetoothCharacteristic.writeValue(feedData);

            showToast('Struk Berhasil Dicetak! 🖨️');
        } catch (error) {
            console.error('Print Error:', error);
            showToast('Gagal Cetak: ' + error.message);
        } finally {
            printBtn.disabled = false;
            connectBtn.disabled = false;
            printBtn.innerHTML = '<i class="fas fa-print"></i> Cetak Struk';
        }
    });

    // Handle Grid Menu
    document.querySelectorAll('.grid-item').forEach(item => {
        item.addEventListener('click', () => {
            if(item.id !== 'grid-settings') {
                showToast(`Menu ${item.getAttribute('data-menu')} segera hadir.`);
            }
        });
    });
});
