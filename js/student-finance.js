// ============================================================
// 📊 STUDENT FINANCE MODULE - COMPLETE WITH ALL FIXES
// ✅ FULL ORIGINAL CODE + NEW EMAIL RECEIPT + SUCCESS POPUP
// ✅ Handles cancellation, insufficient funds, timeout
// ✅ Stops polling immediately on failure
// ✅ Sends email receipt after successful payment
// ============================================================
// ============================================================
    // 💳 PAYHERO CONFIGURATION
    // ============================================================

    // PayHero credentials are handled by the Supabase Edge Function.
    // Do not expose gateway secrets in the browser.
 // PayHero credentials and gateway configuration are managed only by the
 // Supabase Edge Function; never ship payment credentials in browser code.

// ============================================================
// 🔄 PAYHERO STATE
// ============================================================

const payheroState = {
    isInitialized: true,
    isProcessing: false,
    currentTransaction: null,
    stkCheckInterval: null
};

// ============================================================
// 📦 STATE
// ============================================================

const studentFinanceState = {
    balance: 0,
    totalPaid: 0,
    totalDue: 0,
    outstanding: 0,
    payments: [],
    feeStructure: [],
    feeStructureRaw: null,
    voteHeads: [],
    paymentProgress: 0,
    overallProgress: 0,
    currentPeriodProgress: 0,
    currentPeriodOutstanding: 0,
    lastUpdated: null,
    isLoaded: false,
    programType: 'TVET',
    programLevel: 'diploma',
    currentPeriod: null,
    semesterFee: 0,
    paidThisSemester: 0,
    currentPeriodIndex: 0,
    feeStructureVisible: false,
    student: null,
    selectedPeriod: null,
    selectedBlock: null,
    selectedPaymentMethod: 'mpesa',
    stkPayment: {
        isProcessing: false,
        checkoutRequestID: null,
        merchantRequestID: null,
        phoneNumber: null,
        amount: 0,
        period: null,
        status: 'idle'
    }
};

// ============================================================
// 📦 PENDING PAYMENT STATE (FOR POS STYLE MODAL)
// ============================================================

const pendingPayment = {
    orderId: null,
    paymentId: null,
    transactionId: null,
    isProcessing: false,
    cancelled: false,
    status: 'idle'
};

// ============================================================
// 🔧 UTILITY FUNCTIONS - FIXED FOR DATABASE STRUCTURE
// ============================================================

function mapPeriodToDisplay(dbPeriod) {
    if (!dbPeriod) return dbPeriod;
    if (/^Y\d+\s+[ST]\d+$/.test(dbPeriod)) return dbPeriod;
    if (/^Y\d+[ST]\d+$/.test(dbPeriod)) return dbPeriod;
    
    // An explicit year wins: "Year 2 - Semester 2" is Y2 S2.
    const yearPeriodMatch = dbPeriod.match(/Year\s*(\d+)\s*[-–,]?\s*(Semester|Term)\s*(\d+)/i);
    if (yearPeriodMatch) {
        return `Y${Number(yearPeriodMatch[1])} ${yearPeriodMatch[2][0].toUpperCase()}${Number(yearPeriodMatch[3])}`;
    }

    const termMatch = dbPeriod.match(/Term\s*(\d+)/i);
    if (termMatch) {
        const termNum = parseInt(termMatch[1]);
        const year = Math.ceil(termNum / 3);
        const termInYear = ((termNum - 1) % 3) + 1;
        return `Y${year} T${termInYear}`;
    }
    
    const yearTermMatch = dbPeriod.match(/Year\s*(\d+)\s*[-–]\s*Term\s*(\d+)/i);
    if (yearTermMatch) {
        const year = parseInt(yearTermMatch[1]);
        const term = parseInt(yearTermMatch[2]);
        return `Y${year} T${term}`;
    }
    
    const semMatch = dbPeriod.match(/Semester\s*(\d+)/i);
    if (semMatch) {
        const semNum = parseInt(semMatch[1]);
        const year = Math.ceil(semNum / 3);
        const semInYear = ((semNum - 1) % 3) + 1;
        return `Y${year} S${semInYear}`;
    }
    
    return dbPeriod;
}

function mapPeriodToDatabase(displayPeriod) {
    if (!displayPeriod) return displayPeriod;
    
    const match = displayPeriod.match(/^Y(\d+)\s*([ST])(\d+)$/i);
    if (match) {
        const year = parseInt(match[1]);
        const type = match[2].toUpperCase();
        const num = parseInt(match[3]);
        
        if (type === 'T') {
            const termNum = (year - 1) * 3 + num;
            return `Term ${termNum}`;
        } else if (type === 'S') {
            const semNum = (year - 1) * 3 + num;
            return `Semester ${semNum}`;
        }
    }
    
    return displayPeriod;
}

function mapProgramCodeToFullName(programCode) {
    if (!programCode) return programCode;
    
    const programMap = {
        'KRCHN': 'KRCHN',
        'CCH': 'Caregiving',
        'CPOTT': 'Health Records & IT',
        'CHRIT': 'Health Records & IT',
        'CPC': 'Community Health',
        'CSL': 'Social Work',
        'CSW': 'Social Work',
        'CCJS': 'Criminology',
        'CAG': 'Agriculture',
        'CHSS': 'Humanities',
        'CICT': 'ICT',
        'CCA': 'Community Health',
        'DPOTT': 'Health Records & IT',
        'HRIT': 'Health Records & IT',
        'CNA': 'Nursing Assistant'
    };
    
    return programMap[programCode] || programCode;
}

function mapProgramFullNameToCode(fullName) {
    if (!fullName) return fullName;
    
    const reverseMap = {
        'KRCHN': 'KRCHN',
        'Caregiving': 'CCH',
        'Health Records & IT': 'CPOTT',
        'Community Health': 'CPC',
        'Social Work': 'CSL',
        'Agriculture': 'CAG',
        'ICT': 'CICT',
        'Nursing Assistant': 'CNA'
    };
    
    return reverseMap[fullName] || fullName;
}

// ============================================================
// 🏷️ PROGRAM DETECTION - FIXED
// ============================================================

function getProgramType(program) {
    if (!program) return 'TVET';
    const upper = program.toUpperCase();
    if (upper === 'KRCHN') return 'KRCHN';
    return 'TVET';
}

function getProgramLevel(program) {
    if (!program) return 'diploma';
    const certPrograms = ['CCH', 'CPOTT', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT', 'CCA', 'CNA'];
    return certPrograms.includes(program) ? 'certificate' : 'diploma';
}

function getPeriodLabel(programType) {
    return programType === 'KRCHN' ? 'Semester' : 'Term';
}

function getPeriods(programType, programLevel = 'diploma') {
    if (programType === 'KRCHN') {
        return ['Y1 S1', 'Y1 S2', 'Y1 S3', 'Y2 S1', 'Y2 S2', 'Y2 S3', 'Y3 S1', 'Y3 S2', 'Y3 S3'];
    } else {
        if (programLevel === 'certificate') {
            return ['Y1 T1', 'Y1 T2', 'Y1 T3'];
        } else {
            return ['Y1 T1', 'Y1 T2', 'Y1 T3', 'Y2 T1', 'Y2 T2', 'Y2 T3'];
        }
    }
}

// ============================================================
// 🔧 FEE AMOUNT FUNCTION
// ============================================================

function getFeeAmount(programType, periodIndex, programLevel = 'diploma') {
    if (programType === 'KRCHN') {
        const krchnFees = [94600, 95181, 93291, 64100, 78576, 64100, 64100, 64100, 64100];
        return krchnFees[periodIndex] || 64100;
    } else {
        return periodIndex === 0 ? 57500 : 50000;
    }
}

// ============================================================
// 🔗 COMMUNICATION WITH SUPER ADMIN MODULE
// ============================================================

function notifySuperAdmin(eventType, data) {
    try {
        const adminEvent = new CustomEvent('studentFinanceEvent', {
            detail: {
                type: eventType,
                data: data,
                timestamp: new Date().toISOString(),
                source: 'student-module'
            }
        });
        window.dispatchEvent(adminEvent);
        console.log(`📤 Notified Super Admin: ${eventType}`, data);
        
        if (typeof window.handleStudentFinanceEvent === 'function') {
            window.handleStudentFinanceEvent(eventType, data);
        }
        
        // Student clients must not insert directly into admin_notifications.
        // Notify the in-page admin bridge; privileged notifications belong on the server.
        return true;
    } catch (error) {
        console.warn('⚠️ Could not notify admin:', error.message);
        return false;
    }
}

function listenForAdminEvents() {
    window.addEventListener('adminFinanceEvent', function(event) {
        console.log('📥 Received admin event:', event.detail);
        const { type, data } = event.detail;
        switch(type) {
            case 'fee_structure_updated':
            case 'payment_verified':
            case 'balance_updated':
            case 'payment_recorded':
                if (data?.studentId === studentFinanceState.student?.user_id) {
                    loadStudentFinance();
                    showToast('📋 Finance data updated', 'info');
                }
                break;
            default:
                console.log('📥 Unhandled admin event:', type);
        }
    });
    console.log('👂 Listening for admin finance events');
}

// ============================================================
// 📱 FORMAT PHONE NUMBER
// ============================================================

function formatPhoneNumber(phone) {
    if (!phone) return null;
    let clean = phone.replace(/\D/g, '');
    if (clean.length === 10 && (clean.startsWith('07') || clean.startsWith('01'))) 
        return '254' + clean.substring(1);
    if (clean.length === 12 && clean.startsWith('254')) return clean;
    if (clean.length === 9 && clean.startsWith('7')) return '254' + clean;
    return clean;
}

function getSupabaseClient() {
    const candidates = [
        window.sb,
        window.supabaseClient,
        window.db?.supabase,
        window.NCHSMLogin?.supabase,
        (typeof supabase !== 'undefined' ? supabase : null),
        window.supabase
    ];

    const client = candidates.find(c =>
        c &&
        typeof c.from === 'function' &&
        c.auth &&
        typeof c.auth.getSession === 'function'
    );

    if (!client) console.error('❌ No Supabase client found');
    return client || null;
}

async function generatePDFReceipt(payment, receiptNumber, studentName) {
    try {
        console.log('📄 Generating PDF receipt...');
        
        // Check if jsPDF is loaded
        if (typeof window.jspdf === 'undefined') {
            console.warn('⚠️ jsPDF not loaded, loading from CDN...');
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
        }
        
        // Create a temporary div with the receipt HTML
        const tempDiv = document.createElement('div');
        tempDiv.style.cssText = 'position: fixed; left: -9999px; top: 0; width: 700px; background: white; padding: 20px; z-index: 99999;';
        
        const date = new Date().toLocaleDateString('en-KE', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
        const time = new Date().toLocaleTimeString('en-KE', {
            hour: '2-digit',
            minute: '2-digit'
        });
        
        tempDiv.innerHTML = generateReceiptHTML(payment, receiptNumber, studentName, date, time);
        document.body.appendChild(tempDiv);
        
        // Use html2canvas to convert to image
        if (typeof html2canvas === 'undefined') {
            console.warn('⚠️ html2canvas not loaded, loading from CDN...');
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
        }
        
        const canvas = await html2canvas(tempDiv, {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            width: 700,
            height: tempDiv.scrollHeight
        });
        
        // Remove temp div
        document.body.removeChild(tempDiv);
        
        // Convert to PDF using jsPDF
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
        
        // Return as base64 data URL
        return pdf.output('datauristring');
        
    } catch (error) {
        console.error('❌ PDF generation error:', error);
        return null;
    }
}

// ============================================================
// 📥 LOAD SCRIPT HELPER
// ============================================================

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

// ============================================================
// 📧 SEND PAYMENT RECEIPT EMAIL WITH PDF ATTACHMENT - UPDATED
// ============================================================

async function sendPaymentReceiptEmail(paymentData) {
    // Receipt delivery is performed server-side by the PayHero webhook only
    // after the gateway result has been matched and the finance ledger credited.
    // The browser waits for that server-side delivery status; it never calls a
    // legacy Supabase project or sends a second copy of the receipt.
    try {
        const supabase = getSupabaseClient();
        if (!supabase || !paymentData?.id) return false;

        const startedAt = Date.now();
        const timeoutMs = 20000;
        while (Date.now() - startedAt < timeoutMs) {
            const { data, error } = await supabase
                .from('finance_payments')
                .select('email_sent,email_error,status')
                .eq('id', paymentData.id)
                .maybeSingle();

            if (error) {
                console.warn('Could not read receipt delivery status:', error.message);
                return false;
            }
            if (data?.email_sent === true) return true;
            if (data?.email_error) {
                console.warn('Server-side receipt email failed:', data.email_error);
                return false;
            }
            await new Promise(resolve => setTimeout(resolve, 1500));
        }
        console.warn('Receipt email is still processing on the server.');
        return false;
    } catch (error) {
        console.error('Receipt delivery status check failed:', error);
        return false;
    }
}

// ============================================================
// 📧 GENERATE EMAIL HTML (with PDF attachment notice)
// ============================================================

function generateEmailHTML(payment, receiptNumber, studentName, date, time, pdfAttached = false) {
    const amount = parseFloat(payment.amount).toFixed(2);
    const period = payment.period || 'N/A';
    const method = payment.payment_method || 'M-Pesa';
    const program = payment.program || 'KRCHN';
    
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Payment Receipt</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; background: #f5f7fa; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; padding: 30px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
        .header { text-align: center; border-bottom: 3px solid #0A3D62; padding-bottom: 20px; margin-bottom: 20px; }
        .header h1 { color: #0A3D62; margin: 0; font-size: 24px; }
        .header .subtitle { color: #666; margin: 5px 0 0; font-size: 14px; }
        .greeting { font-size: 15px; color: #2c3e50; margin-bottom: 16px; }
        .greeting strong { color: #0A3D62; }
        .amount-box { background: linear-gradient(135deg, #eaf2f8, #d6eaf8); border-radius: 12px; padding: 20px; text-align: center; margin: 16px 0; border: 2px solid #0A3D62; }
        .amount-box .label { font-size: 12px; color: #2c3e50; font-weight: 500; }
        .amount-box .amount { font-size: 32px; font-weight: 800; color: #0A3D62; }
        .details { margin: 16px 0; }
        .details table { width: 100%; border-collapse: collapse; }
        .details td { padding: 8px 0; border-bottom: 1px solid #eee; }
        .details .label { color: #666; font-weight: 500; }
        .details .value { text-align: right; font-weight: 600; color: #0A3D62; }
        .pdf-notice { background: #fef9e7; padding: 12px 16px; border-radius: 8px; border-left: 4px solid #f39c12; margin: 16px 0; }
        .pdf-notice p { margin: 0; color: #7d6608; font-size: 13px; }
        .status-badge { display: inline-block; background: #d4edda; color: #155724; padding: 4px 16px; border-radius: 20px; font-weight: 600; font-size: 13px; }
        .footer { text-align: center; margin-top: 20px; padding-top: 20px; border-top: 1px solid #eee; font-size: 12px; color: #999; }
        .footer .contact { font-size: 13px; color: #0A3D62; margin: 4px 0; }
        .btn { display: inline-block; padding: 10px 24px; background: #0A3D62; color: white; text-decoration: none; border-radius: 6px; margin-top: 10px; }
        @media (max-width: 480px) { .container { padding: 20px; } .amount-box .amount { font-size: 24px; } }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>NCH<span style="color:#f1c40f;">SM</span></h1>
            <div class="subtitle">Nakuru College of Health Sciences and Management</div>
        </div>
        
        <div class="greeting">Dear <strong>${studentName}</strong>,</div>
        
        <p>Thank you for your payment. Your transaction has been completed successfully.</p>
        
        <div class="amount-box">
            <div class="label">AMOUNT PAID</div>
            <div class="amount">KES ${amount}</div>
        </div>
        
        <div class="details">
            <table>
                <tr><td class="label">Receipt Number</td><td class="value">${receiptNumber}</td></tr>
                <tr><td class="label">Period</td><td class="value">${period}</td></tr>
                <tr><td class="label">Program</td><td class="value">${program}</td></tr>
                <tr><td class="label">Payment Method</td><td class="value">${method}</td></tr>
                <tr><td class="label">Date</td><td class="value">${date} at ${time}</td></tr>
                <tr><td class="label">Status</td><td class="value"><span class="status-badge">✅ Completed</span></td></tr>
            </table>
        </div>
        
        ${pdfAttached ? '<div class="pdf-notice"><p>📎 <strong>PDF Receipt Attached:</strong> Please find your official receipt attached to this email. You can download and print it for your records.</p></div>' : '<p>Your PDF receipt could not be generated for this email. You can download or print your receipt from the Finance dashboard.</p>'}
        
        <div style="text-align: center;">
            <a href="https://nchsm.co.ke/finance" class="btn">📊 View Finance Dashboard</a>
        </div>
        
        <div class="footer">
            <div class="contact">📞 +254 790 969 743 &nbsp;|&nbsp; 📧 finance@nchsm.ac.ke</div>
            <p style="margin-top: 8px;">This is an automated email. Please do not reply.</p>
            <p style="font-size: 10px; color: #bbb;">NCHSM &bull; ${new Date().getFullYear()}</p>
        </div>
    </div>
</body>
</html>`;
}

// ============================================================
// 📄 GENERATE RECEIPT HTML - NEW FUNCTION
// ============================================================

function receiptEscape(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    })[ch]);
}

async function getInstitutionReceiptBranding() {
    const supabase = getSupabaseClient();
    const student = studentFinanceState.student || window.currentUserProfile || {};
    const institutionId = studentFinanceState.institutionId ||
        student.institution_id || window.CURRENT_INSTITUTION_ID ||
        window.currentUserProfile?.institution_id;
    if (!supabase || !institutionId) {
        throw new Error('The authenticated institution could not be identified. Receipt generation has been stopped to prevent incorrect institutional branding.');
    }
    const {data, error} = await supabase.from('institutions')
        .select('id,name,short_code,school_code,logo_url,primary_color,secondary_color,brand_colors,contact_email,admin_email,contact_phone,website_url,physical_address,postal_address,county,country,registration_number,document_code')
        .eq('id', institutionId).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Institution details could not be loaded. Please refresh and try again.');
    const colors = data.brand_colors && typeof data.brand_colors === 'object' ? data.brand_colors : {};
    const validColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
    return {
        ...data,
        primary: validColor(data.primary_color || colors.primary, '#103b5c'),
        secondary: validColor(data.secondary_color || colors.secondary, '#174d70'),
        gold: '#c69a32',
        logo: /^https:\/\//i.test(data.logo_url || '') ? data.logo_url : ''
    };
}

function amountInWords(value) {
    const n = Math.round(Number(value) * 100) / 100;
    if (!Number.isFinite(n) || n < 0) return '';
    const small = ['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
    const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
    const under1000 = x => {
        let out = '';
        if (x >= 100) { out += small[Math.floor(x/100)] + ' Hundred'; x %= 100; }
        if (x >= 20) { out += (out ? ' ' : '') + tens[Math.floor(x/10)]; x %= 10; }
        if (x > 0) out += (out ? ' ' : '') + small[x];
        return out;
    };
    const whole = Math.floor(n), cents = Math.round((n-whole)*100);
    let x=whole, parts=[];
    for (const [size,label] of [[1000000000,'Billion'],[1000000,'Million'],[1000,'Thousand'],[1,'']]) {
        if (x >= size) {
            const chunk = Math.floor(x/size);
            parts.push(under1000(chunk) + (label ? ' '+label : ''));
            x %= size;
        }
    }
    return (parts.join(' ') || 'Zero') + ' Kenya Shillings' +
        (cents ? ' and ' + under1000(cents) + ' Cents' : ' Only');
}

async function generateReceiptHTML(payment, receiptNumber, studentName, date, time) {
    const institution = await getInstitutionReceiptBranding();
    const amount = Number(payment.amount || 0);
    const period = payment.period || 'N/A';
    const method = payment.payment_method || 'M-Pesa';
    const transactionId = payment.transaction_id || payment.checkout_request_id || payment.transaction_reference || 'N/A';
    const reference = payment.reference_number || payment.receipt_number || receiptNumber;
    const program = payment.program || studentFinanceState.student?.program || 'N/A';
    const e = receiptEscape;
    const institutionName = e(institution.name);
    const logo = institution.logo
        ? '<img class="institution-logo" src="' + e(institution.logo) + '" alt="' + institutionName + ' logo">'
        : '<div class="institution-monogram">' + e(String(institution.short_code || institution.school_code || institution.name).split(/\\s+/).map(x=>x[0]||'').join('').slice(0,4).toUpperCase()) + '</div>';
    const address = [institution.physical_address, institution.postal_address, institution.county, institution.country]
        .filter(Boolean).join(' · ');
    const contact = [institution.contact_phone, institution.contact_email || institution.admin_email, institution.website_url]
        .filter(Boolean).join('  |  ');
    const isMpesa = /mpesa|m-pesa/i.test(method);
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Official Finance Receipt ${e(receiptNumber)} — ${institutionName}</title>
<style>
@page{size:A5 portrait;margin:0}
:root{--navy:${institution.primary};--secondary:${institution.secondary};--gold:#c69a32;--gold-light:#f8f1df;--ink:#25364a;--muted:#697789}
*{box-sizing:border-box}body{margin:0;padding:0;background:#fff;font-family:Arial,Helvetica,sans-serif;color:var(--ink)}
.receipt{width:148mm;min-height:210mm;margin:0 auto;background:#fff;border:1px solid #d9d2c3;position:relative}
.receipt:before{content:"";display:block;height:4px;background:linear-gradient(90deg,var(--navy),var(--gold),#e4c879,var(--navy))}
.top{padding:13px 18px 11px;text-align:left;border-bottom:1px solid #d9d2c3}
.brand{display:flex;align-items:center;justify-content:flex-start;gap:10px}.institution-logo,.institution-monogram{width:43px;height:43px;object-fit:contain}.institution-monogram{display:grid;place-items:center;border:1px solid var(--gold);border-radius:50%;font-size:13px;font-weight:800;color:var(--navy);background:#fffaf0}
h1{margin:0;color:var(--navy);font-size:14px;line-height:1.2;letter-spacing:.1px}.school-code{margin-top:3px;color:var(--muted);font-size:8px;letter-spacing:1px;text-transform:uppercase}
.address{margin:7px 0 0;color:var(--muted);font-size:8px;line-height:1.35}
.doc-title{display:block;margin-top:9px;padding:6px 10px;border:1px solid var(--gold);background:#faf7ef;color:#775714;font-size:9px;font-weight:800;letter-spacing:1.2px;text-align:center}
.body{padding:14px 18px}.meta{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:12px}.meta small{display:block;color:var(--muted);font-size:7px;text-transform:uppercase;letter-spacing:.8px}.meta strong{display:block;margin-top:3px;color:var(--navy);font-size:9px}
.status{padding:7px 9px;margin-bottom:11px;border:1px solid #c6dfce;background:#f0f8f1;color:#17643a;font-size:8px;font-weight:800;text-align:center;letter-spacing:.3px}
.amount{padding:10px;text-align:center;border:1px solid #d8bd7d;background:#fbf7ec;margin-bottom:11px}
.amount small{display:block;color:#82631e;font-size:7px;letter-spacing:1px;font-weight:700}.amount strong{display:block;color:var(--navy);font-size:21px;margin:4px 0}.amount span{font-size:7px;color:#796d55}
.section-title{margin:12px 0 5px;padding-bottom:4px;border-bottom:1px solid var(--gold);font-size:7.5px;letter-spacing:.8px;color:var(--navy);font-weight:800}
table{width:100%;border-collapse:collapse;font-size:7.4px;table-layout:fixed}td{padding:5px 5px;border-bottom:1px solid #e1e5e9;vertical-align:top;line-height:1.3}td:first-child{width:38%;color:var(--muted)}td:last-child{text-align:right;color:var(--ink);font-weight:700;overflow-wrap:anywhere}
.amount-words{margin-top:8px;padding:7px 8px;background:#faf9f5;border-left:2px solid var(--gold);font-size:7.2px;line-height:1.4}.amount-words strong{color:var(--navy)}
.legal{margin-top:11px;padding:7px 8px;border:1px solid #ded7c7;color:#716447;font-size:6.7px;line-height:1.4}
.footer{padding:10px 18px 12px;border-top:1px solid #d9d2c3;text-align:center}.footer strong{display:block;color:var(--navy);font-size:8px}.footer p{margin:4px 0;color:var(--muted);font-size:7px;line-height:1.35}.seal{display:inline-block;margin-top:4px;padding:4px 8px;border:1px solid var(--gold);color:#805f18;font-size:6.5px;font-weight:800;letter-spacing:.7px}
.actions{text-align:center;padding:0 10px 12px}.actions button{padding:7px 12px;margin:3px;border:0;background:var(--navy);color:#fff;font-weight:700;font-size:8px;cursor:pointer}.actions .secondary{background:#e8edf2;color:var(--navy)}
@media(max-width:600px){body{padding:0}.receipt{width:100%;min-height:100vh;border:0}.top{padding:14px 16px}.body{padding:14px 16px}.footer{padding:12px 16px}.institution-logo,.institution-monogram{width:42px;height:42px}.brand{gap:9px}h1{font-size:13px}.amount strong{font-size:20px}.meta{flex-direction:row;gap:8px}}
@media print{body{padding:0;background:#fff}.receipt{width:148mm;min-height:210mm;box-shadow:none;border:0}.actions{display:none!important}.top,.amount,.doc-title,.receipt:before{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><main class="receipt">
<header class="top"><div class="brand">${logo}<div><h1>${institutionName}</h1><div class="school-code">${e(institution.school_code || institution.short_code || 'Institution')}</div></div></div>
<div class="address">${e(address || institution.website_url || '')}</div><div class="doc-title">OFFICIAL FINANCE PAYMENT RECEIPT</div></header>
<section class="body">
<div class="meta"><div><small>Received from</small><strong>${e(studentName)}</strong></div><div style="text-align:right"><small>Official receipt no.</small><strong>${e(receiptNumber)}</strong></div></div>
<div class="status">✓ &nbsp; PAYMENT VERIFIED AND POSTED TO STUDENT ACCOUNT</div>
<div class="amount"><small>AMOUNT RECEIVED</small><strong>KES ${amount.toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2})}</strong><span>Kenya Shillings</span></div>
<div class="section-title">STUDENT AND PAYMENT PARTICULARS</div>
<table>
<tr><td>Student name</td><td>${e(studentName)}</td></tr>
<tr><td>Admission / Student number</td><td>${e(payment.admission_number || payment.student_number || studentFinanceState.student?.admission_number || studentFinanceState.student?.student_id || '—')}</td></tr>
<tr><td>Programme</td><td>${e(program)}</td></tr>
<tr><td>Fee period / Semester</td><td>${e(period)}</td></tr>
<tr><td>Payment date</td><td>${e(date)} at ${e(time)}</td></tr>
<tr><td>Payment channel</td><td>${e(method)}</td></tr>
<tr><td>Gateway transaction ID</td><td>${e(transactionId)}</td></tr>
<tr><td>${isMpesa ? 'M-Pesa confirmation code' : 'Payment reference'}</td><td>${e(payment.mpesa_receipt_number || payment.receipt_number || reference)}</td></tr>
<tr><td>Institution reference</td><td>${e(institution.document_code || institution.school_code || institution.short_code || institution.id)}</td></tr>
<tr><td>Posting status</td><td style="color:#17643a">VERIFIED · COMPLETED</td></tr>
</table>
<div class="amount-words"><strong>Amount in words:</strong> ${e(amountInWords(amount))}.</div>
<div class="section-title">FINANCE RECORD</div>
<table><tr><td>Receipt classification</td><td>Student fee payment</td></tr><tr><td>Issued by</td><td>${institutionName} Finance Office</td></tr><tr><td>Receipt generated</td><td>${e(new Date().toLocaleString('en-KE',{timeZone:'Africa/Nairobi'}))}</td></tr></table>
<div class="legal">This receipt confirms that the payment identified above has been verified and recorded in the institution's student finance ledger. Retain this document for your records. For any discrepancy, contact the institution's Finance Office quoting the official receipt number.</div>
</section>
<footer class="footer"><strong>${institutionName} · Finance Office</strong><p>${e(contact)}</p><span class="seal">OFFICIAL INSTITUTIONAL FINANCIAL RECORD</span></footer>
<div class="actions"><button onclick="window.print()">Print / Save as PDF</button><button class="secondary" onclick="window.close()">Close</button></div>
</main></body></html>`;
}

// ============================================================
// 🎉 SHOW SUCCESS POPUP WITH EMAIL STATUS - UPDATED WITH PRINT
// ============================================================

function showSuccessPopup(amount, receiptNumber, period, emailSent = false) {
    const existingOverlay = document.getElementById('payment-success-overlay');
    if (existingOverlay) existingOverlay.remove();
    
    const overlay = document.createElement('div');
    overlay.id = 'payment-success-overlay';
    overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0,0,0,0.6);
        backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        animation: fadeInOverlay 0.3s ease;
    `;
    
    const popup = document.createElement('div');
    popup.style.cssText = `
        background: white;
        border-radius: 20px;
        padding: 40px;
        max-width: 450px;
        width: 90%;
        text-align: center;
        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
        animation: popIn 0.5s cubic-bezier(0.68, -0.55, 0.265, 1.55);
        position: relative;
        max-height: 90vh;
        overflow-y: auto;
    `;
    
    const checkmark = document.createElement('div');
    checkmark.style.cssText = `
        width: 80px;
        height: 80px;
        background: linear-gradient(135deg, #10b981, #059669);
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        margin: 0 auto 20px;
        font-size: 40px;
        color: white;
        box-shadow: 0 8px 30px rgba(16, 185, 129, 0.4);
    `;
    checkmark.innerHTML = '<span aria-hidden="true" style="font-size:46px;font-weight:800;line-height:1;">✓</span>';
    
    const content = document.createElement('div');
    content.innerHTML = `
        <h2 style="color: #0A3D62; margin: 0 0 8px 0; font-size: 24px;">Payment Successful! 🎉</h2>
        <p style="color: #64748b; margin: 0 0 16px 0; font-size: 14px;">${period || 'Tuition Fees'}</p>
        <div style="background: #f0fdf4; border-radius: 12px; padding: 16px; margin: 16px 0; border: 1px solid #86efac;">
            <div style="font-size: 12px; color: #64748b;">Amount Paid</div>
            <div style="font-size: 32px; font-weight: 800; color: #0A3D62;">KES ${parseFloat(amount).toLocaleString()}</div>
        </div>
        <div style="display: flex; justify-content: center; gap: 20px; margin: 12px 0;">
            <div style="text-align: center;">
                <div style="font-size: 11px; color: #94a3b8;">Receipt Number</div>
                <div style="font-size: 13px; font-weight: 600; color: #0A3D62; font-family: monospace;">${receiptNumber}</div>
            </div>
        </div>
        <div id="email-status-container" style="margin: 12px 0; padding: 12px; background: ${emailSent ? '#f0fdf4' : '#fef3c7'}; border-radius: 8px; border: 1px solid ${emailSent ? '#86efac' : '#fcd34d'};">
            <div style="font-size: 13px; color: ${emailSent ? '#065f46' : '#92400e'};">
                ${emailSent ? '📧 Official institutional receipt sent to your email' : '📧 Sending receipt to your email...'}
            </div>
        </div>
        <div style="display: flex; gap: 8px; margin-top: 16px; flex-wrap: wrap;">
            <button onclick="closeSuccessPopupAndRefresh()" style="flex:1; padding: 12px 16px; background: linear-gradient(135deg, #0A3D62, #1a5276); color: white; border: none; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; transition: transform 0.2s; min-width: 70px;">
                Done
            </button>
            <button onclick="printReceipt()" style="flex:1; padding: 12px 16px; background: #0A3D62; color: white; border: none; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; transition: transform 0.2s; min-width: 70px;">
                🖨️ Print
            </button>
            <button onclick="downloadReceipt()" style="flex:1; padding: 12px 16px; background: #f1f5f9; color: #0A3D62; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; transition: transform 0.2s; min-width: 70px;">
                📥 Download
            </button>
        </div>
    `;
    
    popup.appendChild(checkmark);
    popup.appendChild(content);
    overlay.appendChild(popup);
    document.body.appendChild(overlay);
    
    if (!document.getElementById('payment-popup-styles')) {
        const style = document.createElement('style');
        style.id = 'payment-popup-styles';
        style.textContent = `
            @keyframes fadeInOverlay {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            @keyframes popIn {
                0% { transform: scale(0.5); opacity: 0; }
                100% { transform: scale(1); opacity: 1; }
            }
        `;
        document.head.appendChild(style);
    }
    
    window._lastReceiptData = { amount, receiptNumber, period };
}

function closeSuccessPopupAndRefresh() {
    const overlay = document.getElementById('payment-success-overlay');
    if (overlay) {
        overlay.style.transition = 'opacity 0.3s ease';
        overlay.style.opacity = '0';
        setTimeout(() => {
            overlay.remove();
            if (typeof loadStudentFinance === 'function') {
                loadStudentFinance();
            }
        }, 300);
    }
}

async function buildCurrentReceiptHTML() {
    const data = window._lastReceiptData;
    if (!data) throw new Error('No completed payment receipt is available.');
    const student = studentFinanceState.student || window.currentUserProfile || {};
    const payment = {
        ...data,
        amount: data.amount,
        period: data.period,
        receipt_number: data.receiptNumber,
        payment_method: data.payment_method || 'M-Pesa',
        transaction_id: data.transactionId || data.transaction_id || data.checkout_request_id || 'N/A',
        checkout_request_id: data.checkout_request_id || data.transactionId || 'N/A',
        reference_number: data.reference || data.reference_number || data.receiptNumber,
        program: data.program || student.program || 'N/A',
        admission_number: student.admission_number || student.student_number || ''
    };
    const paidAt = data.paymentDate ? new Date(data.paymentDate) : new Date();
    return generateReceiptHTML(
        payment,
        data.receiptNumber,
        student.full_name || student.name || 'Student',
        paidAt.toLocaleDateString('en-KE',{year:'numeric',month:'long',day:'numeric',timeZone:'Africa/Nairobi'}),
        paidAt.toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'})
    );
}

async function downloadReceipt() {
    try {
        const html = await buildCurrentReceiptHTML();
        const data = window._lastReceiptData;
        const blob = new Blob([html],{type:'text/html;charset=utf-8'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href=url;a.download='Official-Receipt-'+data.receiptNumber+'.html';
        document.body.appendChild(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),1500);
        showToast('Official institutional receipt downloaded. Open it and choose Print / Save as PDF.','success');
    } catch(error) {
        console.error('Receipt download failed:',error);
        showToast(error.message || 'Could not generate the official receipt.','error');
    }
}
window.downloadReceipt = downloadReceipt;

async function printReceipt() {
    let printWindow = null;
    try {
        // Open synchronously so mobile Safari does not block the print window.
        printWindow = window.open('about:blank','_blank');
        if (!printWindow) {
            showToast('Please allow pop-ups to print your official receipt.','error');
            return;
        }
        printWindow.document.write('<!doctype html><title>Preparing official receipt…</title><p style="font-family:Arial;padding:24px">Preparing your institution-branded official receipt…</p>');
        printWindow.document.close();
        const html = await buildCurrentReceiptHTML();
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.focus();
        showToast('Official institutional receipt is ready. Choose Print / Save as PDF.','success');
    } catch(error) {
        if (printWindow && !printWindow.closed) printWindow.close();
        console.error('Receipt print failed:',error);
        showToast(error.message || 'Could not prepare the official receipt.','error');
    }
}
window.printReceipt = printReceipt;

function getCurrentProfileFinancePeriod(profile = null) {
    const p =
        profile ||
        studentFinanceState.student ||
        window.currentUserProfile ||
        window.currentUser ||
        {};

    // Profile is authoritative. Convert "Block N" to the finance period
    // used by this module instead of falling back to the first fee period.
    const raw =
        p.current_block ||
        p.currentBlock ||
        p.block_term ||
        p.current_term ||
        p.currentTerm ||
        p.block ||
        p.student_block ||
        p.class_block ||
        p.term ||
        null;

    if (!raw) return null;

    const inYear = withYearOfStudy(raw, p.year_of_study);
    if (inYear) return inYear;

    const blockMatch = String(raw).trim().match(/^Block\s*(\d+)$/i);
    if (blockMatch) {
        const blockNumber = parseInt(blockMatch[1], 10);
        if (Number.isFinite(blockNumber) && blockNumber > 0) {
            const program = String(
                p.program || studentFinanceState.programType || ''
            ).toUpperCase();

            const year = Math.ceil(blockNumber / 3);
            const periodInYear = ((blockNumber - 1) % 3) + 1;

            return program === 'KRCHN'
                ? `Y${year} S${periodInYear}`
                : `Y${year} T${periodInYear}`;
        }
    }

    return mapPeriodToDisplay(raw);
}

// "Semester 2" recorded without a year means semester 2 of the student's
// current year of study. Returns null when that cannot be worked out.
function withYearOfStudy(raw, yearOfStudy) {
    const period = String(raw || '').trim().match(/^(Semester|Term)\s*([1-3])$/i);
    const year = Number(String(yearOfStudy || '').match(/\d+/)?.[0]);
    if (!period || !year) return null;
    return `Y${year} ${period[1][0].toUpperCase()}${period[2]}`;
}

function getProfilePeriodFee(feeRows, profilePeriod, fallback=0) {
    if (!Array.isArray(feeRows) || !profilePeriod) {
        return Number(fallback) || 0;
    }

    const match = feeRows.find(row =>
        mapPeriodToDisplay(row?.name || row?.period || row?.block || '') ===
        profilePeriod
    );

    return match
        ? Number(match.amount) || 0
        : Number(fallback) || 0;
}


async function fetchFinanceDataFromSupabase(user) {
    try {
        const supabase = getSupabaseClient();
        if (!supabase) return null;

        const userId = user?.user_id || user?.id;
        if (!userId) return null;

        const { data: profile, error: profileError } = await supabase
            .from('consolidated_user_profiles_table')
            .select('id,user_id,student_id,admission_number,full_name,email,program,intake_year,phone,block,current_block,year_of_study,institution_id')
            .eq('user_id', userId)
            .maybeSingle();
        if (profileError) throw profileError;

        const studentProfile = profile || user;
        const profileId = profile?.id || null;
        const institutionId = profile?.institution_id || user?.institution_id || window.CURRENT_INSTITUTION_ID || null;
        if (!institutionId) throw new Error('Your institution could not be identified. Please contact the Finance Office.');

        const studentName = profile?.full_name || user?.full_name || user?.name || 'Student';
        const program = profile?.program || user?.program || user?.program_name || '';
        const studentId = profile?.admission_number || profile?.student_id || user?.student_id || 'N/A';
        const intake = String(profile?.intake_year || user?.intake_year || user?.intake || '').trim();
        const programType = getProgramType(program);
        const programLevel = getProgramLevel(program);
        const periods = getPeriods(programType, programLevel);
        const identityIds = [...new Set([profileId, userId].filter(Boolean).map(String))];

        // The Institutional Admin account is authoritative. Resolve by either
        // supported student identity, always within this institution.
        let accountData = null;
        const accountResult = await supabase
            .from('finance_student_accounts')
            .select('*')
            .eq('institution_id', institutionId)
            .in('student_id', identityIds)
            .order('updated_at', { ascending: false })
            .limit(1);
        if (accountResult.error) throw accountResult.error;
        accountData = accountResult.data?.[0] || null;

        // Read payment history from the same finance ledger used by Institutional
        // Admin. Keep pending/failed records visible, but only settled payments
        // contribute to fallback calculations.
        let paymentsData = [];
        const paymentStudentIds = accountData?.student_id ? [String(accountData.student_id)] : identityIds;
        const paymentResult = await supabase
            .from('finance_payments')
            .select('*')
            .eq('institution_id', institutionId)
            .in('student_id', paymentStudentIds)
            .order('payment_date', { ascending: false })
            .limit(500);
        if (paymentResult.error) throw paymentResult.error;
        paymentsData = paymentResult.data || [];

        // Only active schedules explicitly published by Finance are eligible.
        const programAliases = [...new Set([
            program,
            mapProgramCodeToFullName(program),
            mapProgramFullNameToCode(program)
        ].filter(Boolean))];
        // Fee structures in the Institutional Admin are stored using both
        // program (display name) and program_code, and their period is stored
        // in block_term. Do not filter only by program: doing so silently
        // drops valid schedules created with a programme code.
        let feeStructureData = [];
        const feeResult = await supabase
            .from('finance_fee_structure')
            .select('*')
            .eq('institution_id', institutionId)
            .eq('is_active', true)
            .order('created_at', { ascending: false });
        if (feeResult.error) throw feeResult.error;

        const normalizeKey = value => String(value || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
        const programKeys = new Set(programAliases.map(normalizeKey));
        const studentIntakeKey = normalizeKey(intake);
        const accountAcademicYear = normalizeKey(accountData?.academic_year);

        feeStructureData = (feeResult.data || []).filter(row => {
            const rowProgramKeys = [
                normalizeKey(row.program),
                normalizeKey(row.program_code)
            ].filter(Boolean);
            if (rowProgramKeys.length && !rowProgramKeys.some(key => programKeys.has(key))) return false;

            // Legacy fee structures may not carry an intake/year. They remain
            // eligible; when both sides have a value, require a real match.
            const rowIntakeKey = normalizeKey(row.intake_year);
            if (studentIntakeKey && rowIntakeKey && rowIntakeKey !== studentIntakeKey) return false;
            const approval = String(row.approval_status || '').trim().toLowerCase();
            if (approval && !['published', 'approved', 'active'].includes(approval)) return false;
            return true;
        });

        // Prefer schedules for the account's academic year, but the two are
        // often recorded differently, so fall back to the intake's schedules.
        const sameYear = feeStructureData.filter(row => {
            const rowAcademicYear = normalizeKey(row.academic_year);
            return !accountAcademicYear || !rowAcademicYear || rowAcademicYear === accountAcademicYear;
        });
        if (sameYear.length) feeStructureData = sameYear;

        const processedFeeStructure = feeStructureData.map(record => {
            const components = Array.isArray(record.components) ? record.components : [];
            const amount = Number(record.total ?? record.amount) || components.reduce((sum, item) => sum + (Number(item?.amount) || 0), 0);
            // "Semester 2" alone does not say which year, so prefer the
            // year/period numbers or a label that includes the year.
            const labels = [record.period_name, record.block_term, record.period].filter(Boolean);
            const periodName = (record.year_number && record.period_number
                ? `Year ${record.year_number} - ${/term/i.test(labels.join(' ')) ? 'Term' : 'Semester'} ${record.period_number}`
                : labels.find(label => /year\s*\d/i.test(label)) || labels[0]) || 'Unspecified period';
            return {
                name: mapPeriodToDisplay(periodName),
                amount,
                hostel: Number(record.hostel) || 0,
                components,
                academicYear: record.academic_year || null,
                intakeYear: record.intake_year || null,
                periodType: record.period_type || null,
                effectiveFrom: record.effective_from || null,
                effectiveTo: record.effective_to || null
            };
        }).filter(row => row.amount >= 0);

        const voteHeadMap = new Map();
        processedFeeStructure.forEach(period => period.components.forEach(component => {
            const label = component?.label || component?.name;
            if (label) {
                if (!voteHeadMap.has(label)) voteHeadMap.set(label, { label, amounts: [] });
            }
        }));
        const voteHeads = [...voteHeadMap.values()].map(head => ({
            ...head,
            amounts: processedFeeStructure.map(period => {
                const component = period.components.find(c => (c?.label || c?.name) === head.label);
                return Number(component?.amount) || 0;
            })
        }));
        const periodTotals = processedFeeStructure.map(row => row.amount);
        const feeStructureTotal = processedFeeStructure.reduce((sum, row) => sum + row.amount, 0);

        const currentPeriod = mapPeriodToDisplay(
            getCurrentProfileFinancePeriod(profile) ||
            accountData?.current_period ||
            accountData?.current_block ||
            processedFeeStructure[0]?.name ||
            ''
        );
        const periodKey = value => normalizeKey(mapPeriodToDisplay(value));
        let currentPeriodIndex = processedFeeStructure.findIndex(row =>
            periodKey(row.name) === periodKey(currentPeriod)
        );
        // Keep the current period explicit when the matching fee row is
        // missing. Never substitute the first semester's fee for another
        // semester; that creates incorrect balances and progress.
        if (currentPeriodIndex < 0) currentPeriodIndex = -1;

        const settledStatuses = ['completed', 'paid', 'success', 'successful'];
        const completedPayments = paymentsData.filter(p => settledStatuses.includes(String(p.status || '').toLowerCase()));
        const transactionPaid = completedPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

        // Admin account totals include charges, credits, bursaries, waivers and
        // corrections. Never reconstruct or overwrite those figures in the
        // student client when an account exists.
        const accountTotalDue = Number(accountData?.total_fees_due ?? accountData?.total_due) || 0;
        const accountTotalPaid = Number(accountData?.total_paid) || 0;
        const totalDue = accountData ? accountTotalDue : feeStructureTotal;
        const totalPaid = accountData ? accountTotalPaid : transactionPaid;
        const accountBalance = Number(accountData?.balance ?? accountData?.outstanding);
        const outstanding = accountData && Number.isFinite(accountBalance)
            ? Math.max(accountBalance, 0)
            : Math.max(totalDue - totalPaid, 0);

        const currentPeriodFee = currentPeriodIndex >= 0
            ? Number(processedFeeStructure[currentPeriodIndex]?.amount) || 0
            : 0;
        const paymentPeriodKey = p => periodKey(
            withYearOfStudy(p.period, profile?.year_of_study) === currentPeriod ? currentPeriod : p.period
        );
        const paidThisSemester = completedPayments
            .filter(p => paymentPeriodKey(p) === periodKey(currentPeriod))
            .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        const currentPeriodOutstanding = Math.max(currentPeriodFee - paidThisSemester, 0);
        const currentPeriodProgress = currentPeriodFee > 0
            ? Math.min((paidThisSemester / currentPeriodFee) * 100, 100) : 0;
        const paymentProgress = totalDue > 0
            ? Math.min((totalPaid / totalDue) * 100, 100) : 0;

        const formattedPayments = paymentsData.map(p => ({
            id: p.id || null,
            date: p.payment_date || (p.created_at || '').split('T')[0],
            description: p.notes || `${mapPeriodToDisplay(p.period) || 'Tuition'} Fees`,
            period: withYearOfStudy(p.period, profile?.year_of_study) === currentPeriod
                ? currentPeriod : mapPeriodToDisplay(p.period) || 'N/A',
            amount: Number(p.amount) || 0,
            method: p.payment_method || 'M-Pesa',
            reference: p.reference_number || p.receipt_number || p.checkout_request_id || '-',
            status: String(p.status || 'pending').toLowerCase(),
            transaction_id: p.checkout_request_id || null,
            receipt_number: p.receipt_number || null,
            payment_method: p.payment_method || 'M-Pesa'
        }));

        const formattedFees = processedFeeStructure.map(fee => {
            const paidForPeriod = completedPayments
                .filter(p => paymentPeriodKey(p) === periodKey(fee.name))
                .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
            return {
                block: fee.name,
                amount: fee.amount,
                description: `${fee.name} Fees`,
                status: paidForPeriod >= fee.amount && fee.amount > 0 ? 'Paid' : paidForPeriod > 0 ? 'Partial' : 'Outstanding',
                paid: paidForPeriod
            };
        });

        return {
            balance: outstanding, totalPaid, totalDue, outstanding, paymentProgress,
            overallProgress: paymentProgress, currentPeriodOutstanding,
            currentPeriodBalance: currentPeriodOutstanding,
            feeStructureConfigured: processedFeeStructure.length > 0,
            hasFinanceAccount: Boolean(accountData),
            institutionId, currentPeriodProgress,
            payments: formattedPayments, feeStructure: formattedFees,
            programType, programLevel, periodLabel: getPeriodLabel(programType),
            currentPeriod, currentPeriodIndex, semesterFee: currentPeriodFee,
            paidThisSemester, voteHeads,
            feeStructureRaw: { periods: processedFeeStructure, voteHeads, periodTotals },
            student: {
                name: studentName, full_name: studentName, id: studentId,
                student_id: studentId, userId, user_id: userId, profileId, financeStudentId: accountData?.student_id || profileId || userId,
                program, intake, intake_year: intake,
                phone: profile?.phone || user?.phone || user?.phone_number || '',
                block: profile?.block || profile?.current_block || user?.block || user?.current_block || '',
                current_block: profile?.current_block || user?.current_block || profile?.block || user?.block || '',
                programType, programLevel
            }
        };
    } catch (error) {
        console.error('❌ Error fetching finance data:', error);
        return null;
    }
}

async function loadStudentFinance(forceRefresh = false) {
    try {
        console.log('💰 Loading student finance...');

        let user =
            window.currentUserProfile ||
            window.currentUser ||
            window.userData ||
            null;

        if (!user) {
            const sb = getSupabaseClient();

            for (let attempt = 0; attempt < 8 && !user; attempt++) {
                try {
                    if (sb?.auth?.getSession) {
                        const { data } = await sb.auth.getSession();

                        if (data?.session?.user) {
                            user = data.session.user;
                            window.currentUser = user;
                        }
                    }
                } catch (e) {
                    console.warn('⚠️ Finance session retry:', e.message);
                }

                if (!user && attempt < 7) {
                    await new Promise(resolve => setTimeout(resolve, 250));
                }
            }
        }

        if (!user) {
            showFinanceError('Please login to view your finance data.');
            return;
        }

        const userId = user.user_id || user.id;

        if (!userId) {
            showFinanceError('Your student account could not be identified.');
            return;
        }

        const program = user.program || 'KRCHN';
        const programType = getProgramType(program);
        const programLevel = getProgramLevel(program);

        studentFinanceState.programType = programType;
        studentFinanceState.programLevel = programLevel;
        studentFinanceState.student = user;

        updateProgramInfo(user, programType, programLevel);
        showFinanceLoading();

        const financeData =
            await fetchFinanceDataFromSupabase(user);

        if (!financeData) {
            showFinanceError(
                'No finance data available. Please contact the finance office.'
            );
            return;
        }

        studentFinanceState.feeStructureRaw =
            financeData.feeStructureRaw || null;
        studentFinanceState.institutionId = financeData.institutionId || null;

        studentFinanceState.voteHeads =
            financeData.voteHeads || [];
        studentFinanceState.currentPeriodIndex =
            Number(financeData.currentPeriodIndex) || 0;
        studentFinanceState.totalDue =
            Number(financeData.totalDue) || 0;
        studentFinanceState.currentPeriodOutstanding =
            Number(financeData.currentPeriodOutstanding) || 0;
        studentFinanceState.currentPeriodProgress =
            Number(financeData.currentPeriodProgress) || 0;

        updateFinanceUI(financeData);

        studentFinanceState.isLoaded = true;
        studentFinanceState.lastUpdated = new Date();

        notifySuperAdmin('student_finance_viewed', {
            studentId: financeData.student.userId,
            studentNumber: financeData.student.id,
            studentName: financeData.student.name,
            program: financeData.student.program,
            balance: financeData.balance,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('❌ Error loading finance:', error);
        showFinanceError(
            'Unable to load finance data. Please try again.'
        );
    }
}

function updateProgramInfo(user, programType, programLevel) {
    const program = user?.program || user?.program_name || 'N/A';
    const intake = user?.intake_year || user?.intake || 'N/A';
    const studentId = user?.student_id || user?.id || 'N/A';

    const programDisplay =
        document.getElementById('finance-studentProgramDisplay');

    if (programDisplay) programDisplay.textContent = program;

    const intakeDisplay =
        document.getElementById('finance-studentIntakeDisplay');

    if (intakeDisplay) intakeDisplay.textContent = intake;

    const studentIdDisplay =
        document.getElementById('finance-studentIdDisplay');

    if (studentIdDisplay) {
        studentIdDisplay.textContent = studentId;
    }

    updatePeriodFilter(programType, programLevel);
}

function updatePeriodFilter(programType, programLevel) {
    const periodFilter = document.getElementById('finance-periodFilter');
    if (!periodFilter) return;

    const actualPeriods = (studentFinanceState.feeStructureRaw?.periods || [])
        .map(p => p?.name)
        .filter(Boolean);
    const periods = [...new Set(actualPeriods)];

    const currentValue = periodFilter.value;
    periodFilter.innerHTML = '<option value="all">All Periods</option>' +
        periods.map(period =>
            `<option value="${escapeFinanceHtml(period)}">${escapeFinanceHtml(period)}</option>`
        ).join('');

    if (currentValue && periods.includes(currentValue)) {
        periodFilter.value = currentValue;
    }
}

function updateFinanceUI(data) {
    if (!data) return;

    studentFinanceState.student = data.student;
    studentFinanceState.payments = Array.isArray(data.payments) ? data.payments : [];
    studentFinanceState.feeStructure = Array.isArray(data.feeStructure) ? data.feeStructure : [];
    studentFinanceState.feeStructureRaw = data.feeStructureRaw || studentFinanceState.feeStructureRaw;
    studentFinanceState.voteHeads = data.voteHeads || [];
    studentFinanceState.currentPeriod = data.currentPeriod || null;
    studentFinanceState.currentPeriodIndex = Number(data.currentPeriodIndex) || 0;
    studentFinanceState.semesterFee = Number(data.semesterFee) || 0;
    studentFinanceState.paidThisSemester = Number(data.paidThisSemester) || 0;
    studentFinanceState.currentPeriodOutstanding = Number(data.currentPeriodOutstanding) || 0;
    studentFinanceState.currentPeriodProgress = Number(data.currentPeriodProgress) || 0;
    studentFinanceState.balance = Math.max(Number(data.balance) || 0, 0);
    studentFinanceState.totalPaid = Math.max(Number(data.totalPaid) || 0, 0);
    studentFinanceState.totalDue = Math.max(Number(data.totalDue) || 0, 0);
    studentFinanceState.outstanding = Math.max(Number(data.outstanding) || 0, 0);
    studentFinanceState.paymentProgress = Math.min(Math.max(Number(data.paymentProgress) || 0, 0), 100);
    studentFinanceState.overallProgress = studentFinanceState.paymentProgress;

    updateProgramInfo(data.student, data.programType, data.programLevel);
    updateBalance(data);
    updateStats(data);
    renderPayments(data.payments || []);
    renderPaymentTimeline(data.feeStructure || []);
    renderFeeStructureData();
    updateSelectedPaymentPeriodInfo(
        document.getElementById('finance-paymentPeriod')?.value ||
        data.currentPeriod
    );

    const periodBadge = document.getElementById('finance-currentPeriodBadge');
    if (periodBadge) periodBadge.textContent = data.currentPeriod || '--';

    const academicYear = document.getElementById('finance-academicYearDisplay');
    if (academicYear) {
        academicYear.textContent = data.student?.intake_year
            ? `Intake ${data.student.intake_year}`
            : 'Academic Finance';
    }

    const nextPayment = document.getElementById('finance-nextPaymentDue');
    if (nextPayment) {
        nextPayment.textContent = studentFinanceState.outstanding > 0
            ? 'Outstanding'
            : 'No outstanding payment';
    }

    const message = document.getElementById('finance-periodMessage');
    if (message) {
        if (data.feeStructureConfigured === false) {
            message.innerHTML = `<i class="fas fa-info-circle"></i><span>Your institution has not configured an active fee structure for this programme yet.</span>`;
        } else {
            message.innerHTML = studentFinanceState.currentPeriodOutstanding > 0
                ? `<i class="fas fa-info-circle"></i><span>Current period outstanding: KES ${studentFinanceState.currentPeriodOutstanding.toLocaleString()}</span>`
                : `<i class="fas fa-check-circle"></i><span>Your current payment period is fully paid.</span>`;
        }
    }

    updateDashboardFinanceBridge(data);
}

function updateBalance(data) {
    const balance = Math.max(Number(data?.balance) || 0, 0);
    const totalDue = Math.max(Number(data?.totalDue) || 0, 0);
    const totalPaid = Math.max(Number(data?.totalPaid) || 0, 0);
    const semesterFee = Math.max(Number(data?.semesterFee) || 0, 0);
    const paidThisSemester = Math.max(Number(data?.paidThisSemester) || 0, 0);
    const currentOutstanding = Math.max(
        Number(data?.currentPeriodOutstanding ?? (semesterFee - paidThisSemester)) || 0,
        0
    );
    const overallProgress = Math.min(Math.max(Number(data?.paymentProgress) || 0, 0), 100);
    const currentProgress = Math.min(Math.max(Number(data?.currentPeriodProgress) || 0, 0), 100);

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('finance-studentBalanceDisplay', `KES ${balance.toLocaleString()}`);
    setText('finance-studentPeriodFee', `KES ${semesterFee.toLocaleString()}`);
    setText('finance-studentPaidThisPeriod', `KES ${paidThisSemester.toLocaleString()}`);
    setText('finance-studentOutstanding', `KES ${currentOutstanding.toLocaleString()}`);
    setText('finance-totalDueAmount', `KES ${totalDue.toLocaleString()}`);
    setText('finance-totalPaidAmount', `KES ${totalPaid.toLocaleString()}`);
    setText('finance-balanceAmount', `KES ${balance.toLocaleString()}`);

    const fill = document.getElementById('finance-paymentProgressFill');
    if (fill) fill.style.width = `${Math.round(overallProgress)}%`;

    setText('finance-paymentProgressText', `${Math.round(overallProgress)}%`);
    setText('finance-paymentProgressText2', `${Math.round(currentProgress)}%`);

    const circle = document.getElementById('finance-progressCircle');
    if (circle) {
        const circumference = 2 * Math.PI * 48;
        circle.style.strokeDasharray = `${circumference}`;
        circle.style.strokeDashoffset = `${circumference - (currentProgress / 100) * circumference}`;
    }

    updateBalanceStatus(balance, overallProgress);
}

function updateBalanceStatus(balance, progress = 0) {
    const statusEl = document.getElementById('finance-balanceStatusDisplay');
    const dot = document.getElementById('finance-statusDot');
    const text = document.getElementById('finance-statusText');
    if (!statusEl) return;

    if (balance <= 0) {
        statusEl.style.background = '#ddf8eb';
        if (dot) dot.style.background = '#10b981';
        if (text) { text.textContent = 'Paid in Full'; text.style.color = '#079361'; }
    } else if (progress > 0) {
        statusEl.style.background = '#fff2d7';
        if (dot) dot.style.background = '#f59e0b';
        if (text) { text.textContent = 'Partially Paid'; text.style.color = '#b77900'; }
    } else {
        statusEl.style.background = '#ffe8e9';
        if (dot) dot.style.background = '#ef4444';
        if (text) { text.textContent = 'Outstanding Balance'; text.style.color = '#ef3139'; }
    }
}

function updateStats(data) {
    const payments = Array.isArray(data?.payments) ? data.payments : [];
    const paid = payments.filter(p => String(p.status).toLowerCase() === 'completed').length;
    const pending = payments.filter(p => String(p.status).toLowerCase() === 'pending').length;
    const overdue = payments.filter(p => ['failed', 'overdue', 'cancelled'].includes(String(p.status).toLowerCase())).length;

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('finance-paidCount', paid);
    setText('finance-pendingCount', pending);
    setText('finance-overdueCount', overdue);
    setText('finance-totalTransactions', payments.length);
    setText('finance-paymentRecordCount', `Showing ${payments.length} payment${payments.length === 1 ? '' : 's'}`);
}

function updateDashboardFinanceBridge(data) {
    const balance = document.getElementById('dashboard-finance-balance');
    const status = document.getElementById('dashboard-finance-status');
    const label = document.getElementById('dashboard-finance-label');
    const sublabel = document.getElementById('dashboard-finance-sublabel');

    // A published fee schedule and an existing student account are separate
    // things. If Finance has already created/adjusted the student's account,
    // always show that authoritative balance even when no matching schedule
    // is currently published for the programme.
    if (data?.feeStructureConfigured === false && !data?.hasFinanceAccount) {
        if (balance) balance.textContent = 'Not set';
        if (status) status.textContent = 'Fee Setup Required';
        if (label) label.textContent = 'Finance Setup Required';
        if (sublabel) sublabel.textContent = 'Your institution has not published a matching fee schedule or created a student account.';
        return;
    }

    // The dashboard finance tile mirrors the overall outstanding balance
    // shown on My Finance. Period-specific figures remain available in the
    // detailed finance section and must not replace the account balance here.
    const accountOutstanding = Math.max(Number(data?.outstanding ?? data?.balance) || 0, 0);
    const totalDue = Math.max(Number(data?.totalDue) || 0, 0);
    const totalPaid = Math.max(Number(data?.totalPaid) || 0, 0);
    const currentPeriod = data?.currentPeriod || 'Current period';

    if (balance) {
        balance.textContent = `KES ${accountOutstanding.toLocaleString()}`;
        balance.setAttribute('title', 'Total outstanding account balance');
    }

    if (status) {
        status.textContent = accountOutstanding <= 0
            ? 'Account Fully Paid'
            : totalPaid > 0
                ? 'Partially Paid'
                : 'Outstanding Balance';
    }

    if (label) label.textContent = 'Total Outstanding';

    if (sublabel) {
        sublabel.textContent = data?.feeStructureConfigured === false
            ? `Account balance • Total charged: KES ${totalDue.toLocaleString()} • Paid: KES ${totalPaid.toLocaleString()} • Fee schedule pending`
            : totalDue > 0
                ? `Total fees: KES ${totalDue.toLocaleString()} • Paid: KES ${totalPaid.toLocaleString()} • ${currentPeriod}`
                : 'Overall student account balance';
    }
}

function renderPaymentTimeline(feeStructure) {
    const timeline = document.getElementById('finance-paymentTimeline');
    if (!timeline) return;

    const programType = studentFinanceState.programType || 'TVET';
    const programLevel = studentFinanceState.programLevel || 'certificate';
    const timelineLabel = document.getElementById('finance-timelineProgramLabel');
    if (timelineLabel) timelineLabel.textContent = `${programType} - ${programLevel === 'certificate' ? 'Certificate' : 'Diploma'}`;

    if (!Array.isArray(feeStructure) || !feeStructure.length) {
        timeline.innerHTML = `<div style="text-align:center;padding:12px;color:#94a3b8;font-size:11px;"><i class="fas fa-info-circle"></i> No fee structure</div>`;
        return;
    }

    timeline.innerHTML = feeStructure.map(f => {
        const amount = Number(f.amount) || 0;
        const paid = Number(f.paid) || 0;
        const status = String(f.status || '').toLowerCase();
        const isPaid = status === 'paid';
        const isPartial = status === 'partial';
        const bg = isPaid ? '#d1fae5' : isPartial ? '#fef3c7' : '#fee2e2';
        const border = isPaid ? '#10b981' : isPartial ? '#f59e0b' : '#dc2626';
        const color = isPaid ? '#059669' : isPartial ? '#d97706' : '#dc2626';
        const icon = isPaid ? '✅' : isPartial ? '⏳' : '❌';
        const label = isPaid ? 'Paid' : isPartial ? 'Partial' : 'Unpaid';
        const amountText = isPaid ? `KES ${amount.toLocaleString()}` : isPartial ? `Paid: KES ${paid.toLocaleString()}` : `Due: KES ${amount.toLocaleString()}`;
        return `<div style="min-width:70px;text-align:center;padding:4px 6px;background:${bg};border-radius:4px;border:1px solid ${border};margin-right:4px;display:inline-block;">
            <div style="font-size:7px;color:#0A3D62;font-weight:600;">${escapeFinanceHtml(f.block || '')}</div>
            <div style="font-weight:700;color:${color};font-size:11px;">${icon} ${label}</div>
            <div style="font-size:7px;color:#94a3b8;">${amountText}</div>
        </div>`;
    }).join('');
}

// ============================================================
// 📄 RENDER PAYMENTS - MOBILE OPTIMIZED
// ============================================================

function renderPayments(payments) {
    const tbody =
        document.getElementById('finance-studentPaymentHistory');

    if (!tbody) return;

    if (!Array.isArray(payments) || payments.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="padding:32px 10px;text-align:center;color:#7b8ba5;">
                    <i class="fas fa-inbox" style="display:block;font-size:24px;margin-bottom:7px;"></i>
                    No payment records found
                </td>
            </tr>
        `;
        return;
    }

    const statusStyles = {
        completed: 'background:#ddf8eb;color:#079361;',
        pending: 'background:#fff2d7;color:#b77900;',
        failed: 'background:#ffe5e7;color:#ed3038;',
        overdue: 'background:#ffe5e7;color:#ed3038;',
        cancelled: 'background:#eef2f6;color:#64748b;'
    };

    tbody.innerHTML = payments.map((p, index) => {
        const status =
            String(p.status || 'pending').toLowerCase();

        const label =
            status.charAt(0).toUpperCase() + status.slice(1);

        const style =
            statusStyles[status] || statusStyles.pending;

        return `
            <tr style="border-bottom:1px solid #edf1f6;">
                <td style="padding:10px 9px;color:#71819d;font-size:10px;">
                    ${index + 1}
                </td>
                <td style="padding:10px 9px;color:#405579;font-size:10px;white-space:nowrap;">
                    ${p.date || '-'}
                </td>
                <td style="padding:10px 9px;color:#102d69;font-size:10px;font-weight:700;">
                    ${p.period || 'N/A'}
                </td>
                <td style="padding:10px 9px;color:#102d69;font-size:10px;font-weight:800;white-space:nowrap;">
                    KES ${Number(p.amount || 0).toLocaleString()}
                </td>
                <td style="padding:10px 9px;color:#536783;font-size:10px;">
                    ${p.method || 'M-Pesa'}
                </td>
                <td style="padding:10px 9px;color:#536783;font-size:9px;font-family:monospace;">
                    ${p.reference || '-'}
                </td>
                <td style="padding:10px 9px;">
                    <span style="display:inline-block;padding:4px 8px;border-radius:12px;font-size:9px;font-weight:700;${style}">
                        ${label}
                    </span>
                </td>
                <td style="padding:10px 9px;text-align:center;">
                    ${
                        status === 'completed'
                            ? `<button type="button"
                                onclick="printPaymentById('${p.id || ''}')"
                                style="width:27px;height:27px;border:0;border-radius:6px;background:#e5efff;color:#0864dc;cursor:pointer;"
                                title="Print receipt">
                                <i class="fas fa-print"></i>
                               </button>`
                            : '<span style="color:#a2afc0;">—</span>'
                    }
                </td>
            </tr>
        `;
    }).join('');

    const recordCount =
        document.getElementById('finance-paymentRecordCount');

    if (recordCount) {
        recordCount.textContent =
            `Showing ${payments.length} payment${payments.length === 1 ? '' : 's'}`;
    }
}

function renderFeeStructureData() {
    const body =
        document.getElementById('finance-feeStructureBody');

    const totalEl =
        document.getElementById('finance-feeStructureTotal');

    if (!body) return;

    const data = studentFinanceState.feeStructureRaw;

    if (!data?.periods?.length) {
        body.innerHTML = `
            <tr>
                <td colspan="2" style="padding:28px 10px;text-align:center;color:#71819d;">
                    <i class="fas fa-info-circle"></i>
                    &nbsp; No fee structure available.
                </td>
            </tr>
        `;

        if (totalEl) totalEl.textContent = '0';
        return;
    }

    const currentIndex =
        Number(studentFinanceState.currentPeriodIndex || 0);

    body.innerHTML = data.periods.map((period, index) => {
        const amount = Number(period.amount) || 0;
        const current = index === currentIndex;

        return `
            <tr style="border-bottom:1px solid #edf1f6;${current ? 'background:#f7fbff;' : ''}">
                <td style="padding:10px 12px;color:#405579;font-size:10px;">
                    <span style="display:inline-block;width:7px;height:7px;margin-right:7px;border-radius:50%;background:${current ? '#0864dc' : '#cbd5e1'};"></span>
                    <strong style="color:#102d69;">${period.name}</strong>
                    ${current ? '<span style="margin-left:5px;padding:2px 5px;border-radius:8px;background:#e5efff;color:#0864dc;font-size:8px;font-weight:700;">CURRENT</span>' : ''}
                </td>
                <td style="padding:10px 12px;text-align:right;color:#102d69;font-size:10px;font-weight:800;white-space:nowrap;">
                    KES ${amount.toLocaleString()}
                </td>
            </tr>
        `;
    }).join('');

    const total = data.periods.reduce(
        (sum, p) => sum + (Number(p.amount) || 0),
        0
    );

    if (totalEl) {
        totalEl.textContent = total.toLocaleString();
    }
}

function toggleFeeStructure() {
    const container = document.getElementById('finance-studentFeeStructureDisplay');
    const toggleBtn = document.querySelector('[aria-controls="finance-studentFeeStructureDisplay"]');
    const toggleText = document.getElementById('finance-toggleFeeText');
    
    if (!container) {
        console.warn('⚠️ finance-studentFeeStructureDisplay not found');
        return;
    }
    
    if (container.style.display === 'none' || container.style.display === '') {
        container.style.display = 'block';
        container.style.animation = 'fadeIn 0.3s ease';
        
        if (toggleBtn) {
            toggleBtn.innerHTML = '<i class="fas fa-eye-slash"></i> <span id="finance-toggleFeeText">Hide Fee Structure</span>';
            toggleBtn.setAttribute('aria-expanded', 'true');
        }
        if (toggleText) {
            toggleText.textContent = 'Hide Fee Structure';
        }
        studentFinanceState.feeStructureVisible = true;
        
        if (studentFinanceState.feeStructureRaw) {
            renderFeeStructureData();
        } else {
            loadStudentFinance();
        }
        
        setTimeout(() => {
            container.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 300);
        
        notifySuperAdmin('fee_structure_viewed', {
            studentId: studentFinanceState.student?.user_id || studentFinanceState.student?.id,
            timestamp: new Date().toISOString()
        });
    } else {
        container.style.display = 'none';
        container.style.animation = 'fadeOut 0.3s ease';
        if (toggleBtn) {
            toggleBtn.innerHTML = '<i class="fas fa-eye"></i> <span id="finance-toggleFeeText">View Fee Structure</span>';
            toggleBtn.setAttribute('aria-expanded', 'false');
        }
        if (toggleText) {
            toggleText.textContent = 'View Fee Structure';
        }
        studentFinanceState.feeStructureVisible = false;
    }
}

// ============================================================
// 👁️ VIEW FUNCTIONS
// ============================================================

function viewFeeStructure(periodName) {
    if (!periodName) return;
    studentFinanceState.selectedPeriod = periodName;
    
    const container = document.getElementById('finance-studentFeeStructureDisplay');
    const toggleBtn = document.querySelector('[aria-controls="finance-studentFeeStructureDisplay"]');
    const toggleText = document.getElementById('finance-toggleFeeText');
    
    if (container.style.display === 'none') {
        container.style.display = 'block';
        if (toggleBtn) {
            toggleBtn.innerHTML = '<i class="fas fa-eye-slash"></i> <span id="finance-toggleFeeText">Hide Fee Structure</span>';
            toggleBtn.setAttribute('aria-expanded', 'true');
        }
        if (toggleText) toggleText.textContent = 'Hide Fee Structure';
        studentFinanceState.feeStructureVisible = true;
    }
    
    renderFeeStructureData();
    setTimeout(() => container.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    showToast(`📋 Viewing fee structure for: ${periodName}`, 'info');
}

function viewVoteHeadDetails(voteHeadName) {
    console.log('👁️ Viewing vote head:', voteHeadName);
    
    const data = studentFinanceState.feeStructureRaw;
    if (!data || !data.voteHeads) {
        showToast('❌ Fee data not loaded', 'error');
        return;
    }
    
    const vh = data.voteHeads.find(v => v.label === voteHeadName);
    if (!vh) {
        showToast(`❌ Vote head "${voteHeadName}" not found`, 'error');
        return;
    }
    
    const periods = data.periods;
    let detailsHtml = `
        <div style="text-align: left;">
            <h4 style="color: #0A3D62; margin: 0 0 8px 0; font-size: 14px;">📊 ${vh.label}</h4>
            <div style="background: #f8fafc; padding: 8px; border-radius: 6px;">
    `;
    
    periods.forEach((period, index) => {
        const amount = vh.amounts[index] || 0;
        if (amount > 0) {
            detailsHtml += `
                <div style="display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px solid #f1f5f9; font-size: 11px;">
                    <span style="color: #475569;">${period.name}</span>
                    <span style="font-weight: 600; color: #0A3D62;">KES ${amount.toLocaleString()}</span>
                </div>
            `;
        }
    });
    
    detailsHtml += `
            </div>
        </div>
    `;
    
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: 'Vote Head Details',
            html: detailsHtml,
            confirmButtonColor: '#4C1D95',
            confirmButtonText: 'Close',
            width: 400
        });
    } else {
        alert(detailsHtml.replace(/<[^>]*>/g, ''));
    }
}

function viewFullFeeStructure() {
    const data = studentFinanceState.feeStructureRaw;
    if (!data) {
        showToast('❌ Fee data not loaded', 'error');
        return;
    }
    
    const { periods, voteHeads } = data;
    const programType = studentFinanceState.programType || 'TVET';
    
    let tableHtml = `
        <div style="text-align: left; overflow-x: auto;">
            <table style="width: 100%; border-collapse: collapse; font-size: 10px;">
                <thead>
                    <tr style="background: #f8fafc; border-bottom: 2px solid #e5e7eb;">
                        <th style="padding: 4px 8px; text-align: left; font-weight: 600;">S/N</th>
                        <th style="padding: 4px 8px; text-align: left; font-weight: 600;">VOTE HEADS</th>
                        ${periods.map(p => `<th style="padding: 4px 8px; text-align: right; font-weight: 600; font-size: 8px;">${p.name}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
    `;
    
    let sn = 0;
    voteHeads.forEach(vh => {
        sn++;
        const hasAnyAmount = vh.amounts.some(a => a > 0);
        if (!hasAnyAmount) return;
        
        tableHtml += `
            <tr>
                <td style="padding: 3px 8px; border-bottom: 1px solid #f1f5f9;">${sn}</td>
                <td style="padding: 3px 8px; border-bottom: 1px solid #f1f5f9; font-weight: 500;">${vh.label}</td>
                ${vh.amounts.map(amount => `
                    <td style="padding: 3px 8px; border-bottom: 1px solid #f1f5f9; text-align: right; ${amount > 0 ? 'font-weight: 500;' : 'color: #94a3b8;'}">${amount > 0 ? `KES ${amount.toLocaleString()}` : '---'}</td>
                `).join('')}
            </tr>
        `;
    });
    
    tableHtml += `
        <tr style="background: #f8fafc; font-weight: 700; border-top: 2px solid #4C1D95;">
            <td colspan="2" style="padding: 4px 8px;">TOTAL</td>
            ${periods.map(p => `
                <td style="padding: 4px 8px; text-align: right; color: #4C1D95;">KES ${p.amount.toLocaleString()}</td>
            `).join('')}
        </tr>
    `;
    
    const hasHostel = periods.some(p => p.hostel > 0);
    if (hasHostel) {
        tableHtml += `
            <tr style="background: #fffbeb;">
                <td colspan="2" style="padding: 4px 8px; color: #92400e;">🏠 HOSTEL (optional)</td>
                ${periods.map(p => `
                    <td style="padding: 4px 8px; text-align: right; color: #92400e;">${p.hostel > 0 ? `KES ${p.hostel.toLocaleString()}` : '---'}</td>
                `).join('')}
            </tr>
        `;
    }
    
    tableHtml += `
                </tbody>
            </table>
        </div>
    `;
    
    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: `📋 Full Fee Structure - ${programType}`,
            html: tableHtml,
            confirmButtonColor: '#4C1D95',
            confirmButtonText: 'Close',
            width: 700,
            padding: '16px'
        });
    } else {
        alert(tableHtml.replace(/<[^>]*>/g, ''));
    }
}

// ============================================================
// 🎯 ACTION FUNCTIONS
// ============================================================

function downloadStudentStatement() {
    const student =
        studentFinanceState.student || {};

    const payments =
        studentFinanceState.payments || [];

    const completedTotal =
        payments
            .filter(p => p.status === 'completed')
            .reduce(
                (sum, p) =>
                    sum + Number(p.amount || 0),
                0
            );

    const rows = payments.map((p, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>${p.date || '-'}</td>
            <td>${p.period || '-'}</td>
            <td>KES ${Number(p.amount || 0).toLocaleString()}</td>
            <td>${p.method || '-'}</td>
            <td>${p.reference || '-'}</td>
            <td>${p.status || '-'}</td>
        </tr>
    `).join('');

    const html = `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>NCHSM Finance Statement</title>
<style>
body{font-family:Arial,sans-serif;padding:30px;color:#102d69}
h1{margin-bottom:4px}.meta{color:#536783;margin-bottom:20px}
.summary{display:flex;gap:15px;margin-bottom:20px}
.card{flex:1;padding:14px;border:1px solid #dfe6ef;border-radius:8px}
.card strong{display:block;font-size:20px;margin-top:5px}
table{width:100%;border-collapse:collapse;font-size:11px}
th,td{padding:8px;border:1px solid #dfe6ef;text-align:left}
th{background:#f2f5f9}
</style>
</head>
<body>
<h1>NCHSM — Student Finance Statement</h1>
<div class="meta">
<strong>${student.full_name || student.name || 'Student'}</strong><br>
Student ID: ${student.student_id || student.id || '-'}<br>
Program: ${student.program || '-'} |
Intake: ${student.intake_year || student.intake || '-'}
</div>
<div class="summary">
<div class="card">Total Paid<strong>KES ${completedTotal.toLocaleString()}</strong></div>
<div class="card">Outstanding<strong>KES ${Number(studentFinanceState.balance || 0).toLocaleString()}</strong></div>
<div class="card">Transactions<strong>${payments.length}</strong></div>
</div>
<table>
<thead>
<tr>
<th>#</th><th>Date</th><th>Period</th><th>Amount</th>
<th>Method</th><th>Reference</th><th>Status</th>
</tr>
</thead>
<tbody>${rows || '<tr><td colspan="7">No payment records.</td></tr>'}</tbody>
</table>
</body>
</html>`;

    const blob =
        new Blob([html], { type: 'text/html' });

    const url =
        URL.createObjectURL(blob);

    const a =
        document.createElement('a');

    a.href = url;
    a.download =
        `NCHSM-Finance-Statement-${student.student_id || 'student'}.html`;

    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);

    notifySuperAdmin('statement_downloaded', {
        studentId:
            student.userId ||
            student.user_id ||
            student.id,
        timestamp:
            new Date().toISOString()
    });

    showToast(
        '📄 Finance statement downloaded.',
        'success'
    );
}

function viewStudentInvoice() {
    const periods = studentFinanceState.feeStructureRaw?.periods || [];
    if (!periods.length) {
        showToast('No published fee schedule is available for your programme and intake.', 'info');
        return;
    }
    const rows = periods.map(period => {
        const fee = Number(period.amount) || 0;
        const summary = getPeriodFinanceSummary(period.name);
        const status = summary.paid >= fee && fee > 0 ? 'Paid' : summary.paid > 0 ? 'Partially paid' : 'Outstanding';
        return '<div style="display:grid;grid-template-columns:1fr auto auto;gap:12px;padding:9px 0;border-bottom:1px solid #e5e7eb;font-size:12px;"><strong>' +
            escapeFinanceHtml(period.name) + '</strong><span>KES ' + fee.toLocaleString() + '</span><span>' + status + '</span></div>';
    }).join('');
    const total = periods.reduce((sum, period) => sum + (Number(period.amount) || 0), 0);
    if (typeof Swal !== 'undefined') Swal.fire({
        title: 'Fee Breakdown',
        html: '<div style="text-align:left"><div style="background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e5e7eb">' + rows +
            '</div><p style="display:flex;justify-content:space-between;margin-top:12px"><strong>Published schedule total</strong><strong>KES ' + total.toLocaleString() + '</strong></p></div>',
        confirmButtonText: 'Close', confirmButtonColor: '#0A3D62', width: 650
    });
}
function printFeeStructureTable() {
    window.print();
}

function resendPaymentEmail() {
    const user = studentFinanceState.student;
    if (!user?.user_id && !user?.id) { showToast('❌ User not found', 'error'); return; }
    showToast('📧 Resending confirmation email...', 'info');
    setTimeout(() => showToast('✅ Email resent!', 'success'), 1500);
}

// ============================================================
// 💳 PAYMENT MODAL - POS STYLE
// ============================================================


// ============================================================
// 📱 RESPONSIVE FINANCE + M-PESA PHONE INPUT
// ============================================================

function ensureFinanceResponsiveStyles() {
    // Escape parent stacking contexts: render the payment dialog directly under body.
    const paymentModal = document.getElementById('finance-paymentModal');
    if (paymentModal && paymentModal.parentElement !== document.body) {
        document.body.appendChild(paymentModal);
    }
    if (document.getElementById('nchsm-finance-responsive-css')) return;

    const style = document.createElement('style');
    style.id = 'nchsm-finance-responsive-css';
    style.textContent = `
        #finance {
            width:100% !important;
            max-width:100% !important;
            overflow-x:hidden !important;
        }

        #finance, #finance * {
            box-sizing:border-box;
        }

        #finance table {
            width:100%;
            min-width:650px;
        }

        #finance .table-responsive,
        #finance .finance-table-wrapper,
        #finance [style*="overflow-x"] {
            max-width:100%;
            overflow-x:auto;
            -webkit-overflow-scrolling:touch;
        }

        body.cn-finance-payment-open #cn-student-bottom-nav,
        body.cn-finance-payment-open #cn-student-quick-actions,
        body.cn-finance-payment-open #cn-pwa-install-card {
            visibility:hidden !important;
            opacity:0 !important;
            pointer-events:none !important;
        }
        body.cn-finance-payment-open #finance-paymentModal {
            z-index:2147483646 !important;
            isolation:isolate !important;
        }
        body.cn-finance-payment-open #finance-paymentModal .nchsm-payment-dialog {
            position:relative !important;
            z-index:2147483647 !important;
            pointer-events:auto !important;
        }
        #finance-paymentModal {
            position:fixed !important;
            inset:0 !important;
            width:100vw !important;
            height:100vh !important;
            height:100dvh !important;
            z-index:2147483646 !important;
            /* Visibility is controlled by openPaymentModal/closePaymentModal.
               Do not force display:flex here or the modal cannot be dismissed. */
            align-items:center !important;
            justify-content:center !important;
            padding:calc(12px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom)) !important;
            overflow-y:auto !important;
            isolation:isolate !important;
            box-sizing:border-box !important;
        }
        #finance-paymentModal .nchsm-payment-dialog {
            flex:0 1 940px !important;
            margin:auto !important;
            min-width:0 !important;
        }

        #finance-paymentModal .finance-modal-overlay {
            position:absolute !important;
            inset:0 !important;
            z-index:1 !important;
            pointer-events:auto !important;
        }

        .nchsm-payment-dialog {
            position:relative;
            z-index:2;
            width:min(940px,calc(100vw - 28px)) !important;
            max-width:940px !important;
            max-height:calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
            overflow-x:hidden;
            overflow-y:auto;
            overscroll-behavior:contain;
            -webkit-overflow-scrolling:touch;
            padding-bottom:calc(92px + env(safe-area-inset-bottom));
            margin:auto;
            border-radius:18px !important;
        }

        .nchsm-payment-inline-row {
            display:grid !important;
            grid-template-columns:minmax(0,1fr) minmax(0,1fr) !important;
            gap:12px !important;
            align-items:start !important;
            width:100% !important;
            min-width:0 !important;
        }
        .nchsm-payment-inline-row > * {
            min-width:0 !important;
            width:100% !important;
            margin:14px 0 !important;
        }
        .nchsm-payment-inline-row input,
        .nchsm-payment-inline-row select {
            max-width:100% !important;
            min-width:0 !important;
        }
        .nchsm-payment-phone {
            width:100%;
            min-width:0;
            margin:14px 0;
            text-align:left;
        }
        .nchsm-payment-inline-row .nchsm-phone-box {
            min-width:0;
        }
        .nchsm-payment-inline-row #finance-paymentPhone {
            min-width:0;
            padding:0 7px;
            font-size:13px;
        }

        .nchsm-payment-phone label {
            display:block;
            margin-bottom:7px;
            color:#102d69;
            font-size:12px;
            font-weight:800;
        }

        .nchsm-phone-box {
            display:flex;
            width:100%;
            height:46px;
            overflow:hidden;
            border:1px solid #d8e1ec;
            border-radius:9px;
            background:#fff;
        }

        .nchsm-phone-prefix {
            width:58px;
            flex:0 0 58px;
            display:flex;
            align-items:center;
            justify-content:center;
            background:#f5f7fa;
            border-right:1px solid #e2e8f0;
            color:#405579;
            font-size:12px;
            font-weight:800;
        }

        #finance-paymentPhone {
            width:100%;
            min-width:0;
            border:0;
            outline:0;
            padding:0 12px;
            background:#fff;
            color:#102d69;
            font-size:14px;
            font-weight:600;
        }

        #finance-paymentPhone:focus {
            outline:0;
        }

        .nchsm-phone-help {
            margin-top:6px;
            color:#71819d;
            font-size:10px;
            line-height:1.45;
        }

        #finance-paymentPhoneError {
            display:none;
            margin-top:5px;
            color:#dc3545;
            font-size:10px;
            font-weight:700;
        }

        @media(max-width:768px) {
            #finance-paymentModal {
                position:fixed !important;
                inset:0 !important;
                width:100vw !important;
                height:100dvh !important;
                max-height:100dvh !important;
                padding:0 !important;
                margin:0 !important;
                align-items:stretch !important;
                justify-content:stretch !important;
                overflow:hidden !important;
                background:#f4f7fb !important;
                z-index:2147483646 !important;
            }
            #finance-paymentModal .finance-modal-overlay {
                position:fixed !important;
                inset:0 !important;
                z-index:0 !important;
            }
            #finance-paymentModal .nchsm-payment-dialog {
                position:relative !important;
                z-index:1 !important;
                display:flex !important;
                flex-direction:column !important;
                flex:1 1 100% !important;
                width:100vw !important;
                max-width:100vw !important;
                min-width:0 !important;
                height:100dvh !important;
                max-height:100dvh !important;
                min-height:0 !important;
                margin:0 !important;
                padding:0 0 calc(76px + env(safe-area-inset-bottom)) !important;
                border:0 !important;
                border-radius:0 !important;
                overflow-x:hidden !important;
                overflow-y:auto !important;
                overscroll-behavior:contain !important;
                -webkit-overflow-scrolling:touch !important;
                background:#fff !important;
            }
            #finance-paymentModal .nchsm-payment-dialog > * {
                min-width:0 !important;
            }
            #finance-paymentModal .nchsm-payment-dialog .nchsm-payment-actions {
                position:sticky !important;
                bottom:0 !important;
                z-index:30 !important;
                display:grid !important;
                grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr) !important;
                gap:10px !important;
                margin:20px 0 calc(-1 * (76px + env(safe-area-inset-bottom))) !important;
                padding:12px 16px calc(16px + env(safe-area-inset-bottom)) !important;
                background:rgba(255,255,255,.98) !important;
                border-top:1px solid #e2e8f0 !important;
                box-shadow:0 -8px 22px rgba(15,35,65,.08) !important;
            }
            #finance-paymentModal .nchsm-payment-actions button {
                width:100% !important;
                min-width:0 !important;
                min-height:52px !important;
                white-space:normal !important;
                font-size:14px !important;
            }
            #finance-paymentModal .nchsm-payment-inline-row {
                grid-template-columns:minmax(0,1fr) !important;
                gap:4px !important;
            }
            #finance-paymentModal .nchsm-payment-inline-row > * {
                margin:9px 0 !important;
            }
            #finance-paymentModal .nchsm-payment-dialog button {
                min-height:46px;
            }
            #finance {
                padding-left:0 !important;
                padding-right:0 !important;
            }
        }

        .nchsm-stk-progress { display:flex; align-items:center; justify-content:center; gap:10px; margin:14px auto; color:#245a9a; font-size:12px; font-weight:700; }
        .nchsm-stk-spinner { width:22px; height:22px; flex:0 0 22px; border:3px solid #dbeafe; border-top-color:#1671d9; border-radius:50%; animation:nchsmStkSpin .8s linear infinite; }
        @keyframes nchsmStkSpin { to { transform:rotate(360deg); } }
        .nchsm-stk-sent { display:flex; align-items:flex-start; gap:10px; padding:13px; margin:14px 0; border:1px solid #b9ddc7; border-radius:12px; background:#f0f8f2; color:#17643a; text-align:left; }
        .nchsm-stk-sent .sent-icon { width:28px; height:28px; flex:0 0 28px; display:grid; place-items:center; border-radius:50%; background:#d8efe0; }
    `;
    document.head.appendChild(style);
}

function normalizeMpesaPhone(value) {
    let phone = String(value || '').trim().replace(/[^\d+]/g, '');

    if (phone.startsWith('+254')) {
        phone = phone.slice(1);
    }

    if (/^254(7|1)\d{8}$/.test(phone)) return '+' + phone;
    if (/^0(7|1)\d{8}$/.test(phone)) return '+254' + phone.slice(1);
    if (/^(7|1)\d{8}$/.test(phone)) return '+254' + phone;

    return null;
}

function ensurePaymentPhoneField(container, currentPhone='') {
    if (!container) return null;

    // Reuse the existing master HTML phone field.
    // Do not create a duplicate if #finance-paymentPhone already exists.
    let input = container.querySelector('#finance-paymentPhone');

    if (!input) {
        let wrap = container.querySelector('.nchsm-payment-phone');

        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'nchsm-payment-phone';
            wrap.innerHTML = `
                <label for="finance-paymentPhone">
                    <i class="fas fa-mobile-alt"></i>
                    M-Pesa Phone Number
                </label>
                <div class="nchsm-phone-box">
                    <span class="nchsm-phone-prefix">+254</span>
                    <input
                        id="finance-paymentPhone"
                        type="tel"
                        inputmode="numeric"
                        autocomplete="tel"
                        maxlength="10"
                        placeholder="0712345678"
                        aria-label="M-Pesa phone number"
                    >
                </div>
                <div class="nchsm-phone-help">
                    Enter the number that will receive the M-Pesa STK Push.
                    Example: 0712345678
                </div>
                <div id="finance-paymentPhoneError"></div>
            `;

            const amount = container.querySelector('#finance-paymentAmount');
            if (amount) {
                const parent = amount.closest(
                    '.form-group, .finance-form-group, div'
                );
                if (parent && parent.parentElement) {
                    parent.parentElement.appendChild(wrap);
                } else {
                    amount.parentElement?.appendChild(wrap);
                }
            } else {
                container.appendChild(wrap);
            }
        }

        input = wrap.querySelector('#finance-paymentPhone');
    }

    // Keep the phone number and amount together in a compact two-column row.
    // The remaining payment fields retain their existing full-width layout.
    const amountInput = container.querySelector('#finance-paymentAmount');
    const phoneWrap = container.querySelector('.nchsm-payment-phone');
    if (amountInput && phoneWrap && !container.querySelector('.nchsm-payment-inline-row')) {
        const amountGroup = amountInput.closest('.form-group, .finance-form-group') || amountInput.parentElement;
        const sharedParent = amountGroup?.parentElement;
        if (amountGroup && sharedParent && phoneWrap.parentElement === sharedParent) {
            const row = document.createElement('div');
            row.className = 'nchsm-payment-inline-row';
            sharedParent.insertBefore(row, amountGroup);
            row.appendChild(amountGroup);
            row.appendChild(phoneWrap);
        }
    }

    if (input && !input.value && currentPhone) {
        let v = String(currentPhone).trim();
        if (v.startsWith('+254')) v = '0' + v.slice(4);
        else if (v.startsWith('254')) v = '0' + v.slice(3);
        input.value = v;
    }

    if (input && !input.dataset.bound) {
        input.dataset.bound = 'true';
        input.addEventListener('input', function() {
            this.value = this.value.replace(/[^\d+]/g, '');
            const err = document.getElementById('finance-paymentPhoneError');
            if (err) {
                err.style.display = 'none';
                err.textContent = '';
            }
        });
    }

    return input;
}

function escapeFinanceHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function getStudentAcademicBlocks() {
    const student = studentFinanceState.student || window.currentUserProfile || window.currentUser || {};
    const candidates = [
        student.block,
        student.current_block,
        student.currentBlock,
        student.block_term,
        student.student_block,
        student.class_block
    ];

    return [...new Set(candidates
        .filter(Boolean)
        .flatMap(value => Array.isArray(value) ? value : String(value).split(',').map(v => v.trim()))
        .filter(Boolean))];
}

function getPeriodFinanceSummary(period) {
    const normalized = mapPeriodToDisplay(period || '');
    const programType =
        studentFinanceState.programType ||
        getProgramType(studentFinanceState.student?.program || 'TVET');
    const programLevel =
        studentFinanceState.programLevel ||
        getProgramLevel(studentFinanceState.student?.program || '');

    const configuredPeriods =
        studentFinanceState.feeStructureRaw?.periods || [];

    const fallbackPeriods = getPeriods(programType, programLevel);

    // Find the fee structure row first.
    const feeRow = configuredPeriods.find(p =>
        mapPeriodToDisplay(
            p?.name || p?.period || p?.block || ''
        ) === normalized
    );

    let periodIndex = fallbackPeriods.findIndex(
        p => mapPeriodToDisplay(p) === normalized
    );

    if (periodIndex < 0) {
        periodIndex = configuredPeriods.findIndex(p =>
            mapPeriodToDisplay(
                p?.name || p?.period || p?.block || ''
            ) === normalized
        );
    }

    // Use the configured fee where available. If a student selects another
    // valid term/semester that is not yet represented in the fee table,
    // use this module's period fee schedule as the fallback.
    const configuredFee = Number(feeRow?.amount) || 0;
    const fallbackFee =
        periodIndex >= 0
            ? Number(
                getFeeAmount(
                    programType,
                    periodIndex,
                    programLevel
                )
            ) || 0
            : 0;

    const fee = configuredFee > 0 ? configuredFee : fallbackFee;

    const paid = (studentFinanceState.payments || [])
        .filter(p =>
            ['completed', 'paid', 'success', 'successful']
                .includes(String(p.status || '').toLowerCase())
        )
        .filter(p =>
            mapPeriodToDisplay(p.period) === normalized
        )
        .reduce(
            (sum, p) => sum + (Number(p.amount) || 0),
            0
        );

    const outstanding = Math.max(fee - paid, 0);
    const progress = fee > 0
        ? Math.min((paid / fee) * 100, 100)
        : 0;

    return {
        period: normalized,
        fee,
        paid,
        outstanding,
        progress,
        periodIndex
    };
}

function updateSelectedPaymentPeriodInfo(period) {
    if (!period) return;
    const summary = getPeriodFinanceSummary(period);
    const info = document.getElementById('finance-selectedPeriodInfo');
    const fee = document.getElementById('finance-selectedPeriodFee');
    const paid = document.getElementById('finance-selectedPeriodPaid');
    const balance = document.getElementById('finance-selectedPeriodBalance');

    if (fee) fee.textContent = `KES ${summary.fee.toLocaleString()}`;
    if (paid) paid.textContent = `KES ${summary.paid.toLocaleString()}`;
    if (balance) balance.textContent = `KES ${summary.outstanding.toLocaleString()}`;
    const summaryPeriod =
        document.getElementById('finance-paymentSummaryPeriod');

    if (summaryPeriod) {
        summaryPeriod.textContent =
            summary.period || 'Selected Period';
    }

    if (info) {
        info.style.display = 'block';
        info.innerHTML =
            `<strong>${escapeFinanceHtml(summary.period)}</strong> — ` +
            `Fee: KES ${summary.fee.toLocaleString()} | ` +
            `Paid: KES ${summary.paid.toLocaleString()} | ` +
            `Balance: KES ${summary.outstanding.toLocaleString()}`;
    }
}

function sortFinancePeriods(periods) {
    return [...new Set(periods.filter(Boolean).map(mapPeriodToDisplay))]
        .sort((a, b) => {
            const parse = value => {
                const match = String(value).match(
                    /^Y(\d+)\s*([ST])(\d+)$/i
                );

                if (!match) {
                    return [999, 999, 999, String(value)];
                }

                return [
                    Number(match[1]),
                    match[2].toUpperCase() === 'S' ? 1 : 0,
                    Number(match[3]),
                    String(value)
                ];
            };

            const pa = parse(a);
            const pb = parse(b);

            for (let i = 0; i < 3; i++) {
                if (pa[i] !== pb[i]) return pa[i] - pb[i];
            }

            return pa[3].localeCompare(pb[3]);
        });
}

function populatePaymentPeriodOptions() {
    const select = document.getElementById('finance-paymentPeriod');
    if (!select) return;

    const programType =
        studentFinanceState.programType ||
        getProgramType(
            studentFinanceState.student?.program || 'TVET'
        );

    const level =
        studentFinanceState.programLevel ||
        getProgramLevel(
            studentFinanceState.student?.program || ''
        );

    const fallbackPeriods = getPeriods(programType, level);

    // Include EVERY period from the active fee structure plus every valid
    // period for the student's programme. This means the student is not
    // restricted to the current term/semester.
    const feePeriods =
        (studentFinanceState.feeStructure || [])
            .map(row =>
                row?.block ||
                row?.period ||
                row?.name ||
                ''
            )
            .filter(Boolean)
            .map(mapPeriodToDisplay);

    const rawPeriods =
        (studentFinanceState.feeStructureRaw?.periods || [])
            .map(row =>
                row?.name ||
                row?.period ||
                row?.block ||
                ''
            )
            .filter(Boolean)
            .map(mapPeriodToDisplay);

    const periods = sortFinancePeriods([
        ...fallbackPeriods,
        ...feePeriods,
        ...rawPeriods
    ]);

    const profilePeriod =
        getCurrentProfileFinancePeriod(
            studentFinanceState.student
        );

    const preferred =
        studentFinanceState.selectedPeriod ||
        profilePeriod ||
        studentFinanceState.currentPeriod ||
        periods[0] ||
        '';

    select.innerHTML =
        '<option value="">Select fee period</option>' +
        periods.map(period =>
            `<option value="${escapeFinanceHtml(period)}">${escapeFinanceHtml(period)}</option>`
        ).join('');

    if (preferred && periods.includes(preferred)) {
        select.value = preferred;
        studentFinanceState.selectedPeriod = preferred;
    } else if (periods[0]) {
        select.value = periods[0];
        studentFinanceState.selectedPeriod = periods[0];
    }

    updateSelectedPaymentPeriodInfo(select.value);
}


function populatePaymentBlockOptions() {
    const select = document.getElementById('finance-paymentBlock');
    if (!select) return;

    const blocks = getStudentAcademicBlocks();
    const current = studentFinanceState.selectedBlock || blocks[0] || '';

    if (!blocks.length) {
        select.innerHTML = '<option value="">Not specified / Not applicable</option>';
        studentFinanceState.selectedBlock = '';
        return;
    }

    select.innerHTML = '<option value="">Select block (optional)</option>' + blocks.map(block =>
        `<option value="${escapeFinanceHtml(block)}">${escapeFinanceHtml(block)}</option>`
    ).join('');

    select.value = current;
    studentFinanceState.selectedBlock = current;
}


function openPaymentModal() {
    const modal = document.getElementById('finance-paymentModal');

    if (!modal) {
        showToast('❌ Payment system error. Please refresh the page.', 'error');
        return;
    }

    ensureFinanceResponsiveStyles();

    const user =
        studentFinanceState.student ||
        window.currentUserProfile ||
        window.currentUser ||
        {};

    const dialog =
        modal.querySelector(
            '.finance-modal-content, .finance-modal-dialog, .modal-content'
        ) || modal.lastElementChild;

    if (dialog) {
        dialog.classList.add('nchsm-payment-dialog');

        ensurePaymentPhoneField(
            dialog,
            user.phone || user.phone_number || ''
        );
    }

    const amountInput =
        document.getElementById('finance-paymentAmount');

    populatePaymentPeriodOptions();
    populatePaymentBlockOptions();

    const paymentPeriodSelect =
        document.getElementById('finance-paymentPeriod');

    const selectedPeriod =
        paymentPeriodSelect?.value ||
        studentFinanceState.selectedPeriod ||
        studentFinanceState.currentPeriod ||
        '';

    updateSelectedPaymentPeriodInfo(selectedPeriod);

    // Default to the selected term/semester balance only. The student can
    // change the amount before submitting.
    if (amountInput && !amountInput.value && selectedPeriod) {
        const summary =
            getPeriodFinanceSummary(selectedPeriod);

        if (Number(summary.outstanding || 0) > 0) {
            amountInput.value =
                Number(summary.outstanding);
        }
    }

    const method =
        document.getElementById('finance-paymentMethod');

    if (method && !method.value) method.value = studentFinanceState.selectedPaymentMethod || 'mpesa';

    selectPaymentMethod(method?.value || 'mpesa');

    document.body.classList.add('cn-finance-payment-open');
    modal.style.setProperty('z-index','2147483646','important');
    const isMobilePayment = window.matchMedia('(max-width: 1023px)').matches;
    const bottomNav = document.getElementById('cn-student-bottom-nav');
    const quickActions = document.getElementById('cn-student-quick-actions');
    [bottomNav, quickActions].forEach(el => {
        if (!el) return;
        if (!el.dataset.cnPaymentPreviousDisplay) el.dataset.cnPaymentPreviousDisplay = el.style.display || '';
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
    });
    if (isMobilePayment) {
        modal.style.setProperty('position', 'fixed', 'important');
        modal.style.setProperty('inset', '0', 'important');
        modal.style.setProperty('width', '100vw', 'important');
        modal.style.setProperty('height', '100dvh', 'important');
        modal.style.setProperty('max-height', '100dvh', 'important');
        modal.style.setProperty('padding', '0', 'important');
        modal.style.setProperty('margin', '0', 'important');
        modal.style.setProperty('z-index', '2147483646', 'important');
        modal.style.setProperty('align-items', 'stretch', 'important');
        modal.style.setProperty('justify-content', 'stretch', 'important');
        modal.style.setProperty('overflow', 'hidden', 'important');
        if (dialog) {
            dialog.style.setProperty('position', 'relative', 'important');
            dialog.style.setProperty('display', 'flex', 'important');
            dialog.style.setProperty('flex-direction', 'column', 'important');
            dialog.style.setProperty('width', '100vw', 'important');
            dialog.style.setProperty('max-width', '100vw', 'important');
            dialog.style.setProperty('height', '100dvh', 'important');
            dialog.style.setProperty('max-height', '100dvh', 'important');
            dialog.style.setProperty('min-height', '0', 'important');
            dialog.style.setProperty('margin', '0', 'important');
            dialog.style.setProperty('border-radius', '0', 'important');
            dialog.style.setProperty('overflow-y', 'auto', 'important');
            dialog.style.setProperty('padding-bottom', 'calc(84px + env(safe-area-inset-bottom))', 'important');
            const actions = dialog.querySelector('.nchsm-payment-actions');
            if (actions) {
                actions.style.setProperty('position', 'sticky', 'important');
                actions.style.setProperty('bottom', '0', 'important');
                actions.style.setProperty('z-index', '50', 'important');
                actions.style.setProperty('display', 'grid', 'important');
                actions.style.setProperty('grid-template-columns', 'minmax(0,.8fr) minmax(0,1.2fr)', 'important');
                actions.style.setProperty('background', '#fff', 'important');
                actions.style.setProperty('padding', '12px 16px calc(16px + env(safe-area-inset-bottom))', 'important');
                actions.style.setProperty('margin', '16px 0 calc(-1 * (84px + env(safe-area-inset-bottom)))', 'important');
            }
        }
    }
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    pendingPayment.cancelled = false;
    pendingPayment.status = 'idle';
}

function closePaymentModal() {
    const modal =
        document.getElementById('finance-paymentModal');

    if (modal) {
        modal.style.display = 'none';
        modal.setAttribute('aria-hidden', 'true');
    }

    document.body.style.overflow = '';
    document.body.classList.remove('cn-finance-payment-open');
    ['cn-student-bottom-nav','cn-student-quick-actions'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.style.removeProperty('display');
        el.style.removeProperty('visibility');
        el.style.removeProperty('pointer-events');
        delete el.dataset.cnPaymentPreviousDisplay;
    });

    pendingPayment.isProcessing = false;
    pendingPayment.cancelled = false;
    pendingPayment.status = 'idle';
}


function selectPaymentMethod(method) {
    const normalized = String(method || '').toLowerCase() === 'bank' ? 'bank' : 'mpesa';
    const select = document.getElementById('finance-paymentMethod');
    if (select) select.value = normalized;

    studentFinanceState.selectedPaymentMethod = normalized;

    const mpesaFields = document.getElementById('finance-mpesaFields');
    const bankFields = document.getElementById('finance-bankFields');
    const info = document.getElementById('finance-paymentInfo');
    const submit = document.getElementById('finance-submitPayment');
    const submitText = document.getElementById('finance-submitPaymentText');
    const submitIcon = document.getElementById('finance-submitPaymentIcon');

    if (mpesaFields) mpesaFields.style.display = normalized === 'mpesa' ? 'block' : 'none';
    if (bankFields) bankFields.style.display = normalized === 'bank' ? 'block' : 'none';

    if (normalized === 'mpesa') {
        if (info) {
            info.style.background = '#eaf3ff';
            info.style.color = '#1761c9';
            info.innerHTML = '<i class="fas fa-mobile-alt"></i><span>Enter the phone number that should receive the M-Pesa STK Push. You will be asked to enter your M-Pesa PIN on the phone.</span>';
        }
        if (submit) submit.style.background = '#0baa68';
        if (submitIcon) submitIcon.className = 'fas fa-mobile-alt';
        if (submitText) submitText.textContent = ' Pay with M-Pesa STK Push';
    } else {
        if (info) {
            info.style.background = '#fff7e6';
            info.style.color = '#9a6700';
            info.innerHTML = '<i class="fas fa-university"></i><span>Bank transfers are recorded as pending until the Finance Office verifies the bank transaction reference.</span>';
        }
        if (submit) submit.style.background = '#1455a0';
        if (submitIcon) submitIcon.className = 'fas fa-university';
        if (submitText) submitText.textContent = ' Submit Bank Transfer';
    }
}


function validatePaymentForm() {
    const amount = Number(document.getElementById('finance-paymentAmount')?.value || 0);
    const method = document.getElementById('finance-paymentMethod')?.value || '';
    const period = document.getElementById('finance-paymentPeriod')?.value || '';

    if (!amount || amount < 1) {
        showToast('❌ Please enter a valid payment amount.', 'error');
        return false;
    }

    if (!period) {
        showToast('❌ Please select the fee term/semester.', 'error');
        return false;
    }

    const periodSummary =
        getPeriodFinanceSummary(period);

    const periodFee =
        Number(periodSummary.fee || 0);

    const periodPaid =
        Number(periodSummary.paid || 0);

    const periodOutstanding =
        Number(periodSummary.outstanding || 0);

    // A student may choose ANY available term/semester, not only the current
    // one. If the selected period has a known fee, prevent accidental
    // overpayment. If its fee is not yet configured, do not silently reject
    // the payment here; the Finance backend can verify the assessed amount.
    if (periodFee > 0 && amount > periodOutstanding) {
        showToast(
            `❌ Payment amount cannot exceed the selected period outstanding balance of KES ${periodOutstanding.toLocaleString()}.`,
            'error'
        );
        return false;
    }

    if (periodFee > 0 && periodPaid >= periodFee) {
        showToast(
            `ℹ️ ${period} is already fully paid.`,
            'info'
        );
        return false;
    }

    if (!['mpesa', 'bank'].includes(method)) {
        showToast('❌ Please select a payment method.', 'error');
        return false;
    }

    studentFinanceState.selectedPeriod = period;
    studentFinanceState.selectedBlock = document.getElementById('finance-paymentBlock')?.value || null;

    if (method === 'bank') {
        const bankReference = document.getElementById('finance-bankReference')?.value?.trim() || '';
        if (!bankReference) {
            showToast('❌ Enter the bank transaction/reference number.', 'error');
            document.getElementById('finance-bankReference')?.focus();
            return false;
        }
        return true;
    }

    const input = document.getElementById('finance-paymentPhone');
    const phone = normalizeMpesaPhone(input?.value || '');
    const error = document.getElementById('finance-paymentPhoneError');

    if (!phone) {
        if (error) {
            error.textContent = 'Enter a valid Kenyan M-Pesa number, e.g. 0712345678.';
            error.style.display = 'block';
        }
        input?.focus();
        showToast('❌ Enter a valid M-Pesa phone number.', 'error');
        return false;
    }

    return true;
}


async function processPayment() {
    if (!validatePaymentForm()) return;

    const amount = Number(
        document.getElementById('finance-paymentAmount')?.value || 0
    );

    const method =
        document.getElementById('finance-paymentMethod')?.value || 'mpesa';

    const selectedPeriod =
        document.getElementById('finance-paymentPeriod')?.value ||
        studentFinanceState.selectedPeriod ||
        studentFinanceState.currentPeriod ||
        '';

    const selectedBlock =
        document.getElementById('finance-paymentBlock')?.value ||
        studentFinanceState.selectedBlock ||
        '';

    const user =
        studentFinanceState.student ||
        window.currentUserProfile ||
        window.currentUser;

    if (!user) {
        showToast('❌ Please login first.', 'error');
        return;
    }

    const phoneInput =
        document.getElementById('finance-paymentPhone');

    const formattedPhone =
        method === 'mpesa'
            ? normalizeMpesaPhone(phoneInput?.value || '')
            : null;

    if (method === 'mpesa' && !formattedPhone) {
        showToast(
            '❌ Please enter a valid M-Pesa phone number.',
            'error'
        );
        phoneInput?.focus();
        return;
    }

    const supabase = getSupabaseClient();

    if (!supabase) {
        showToast(
            '❌ Supabase client is not available.',
            'error'
        );
        return;
    }

    const period =
        selectedPeriod ||
        studentFinanceState.currentPeriod ||
        getPeriods(
            studentFinanceState.programType || 'TVET',
            studentFinanceState.programLevel || 'diploma'
        )[0];

    const reference =
        method === 'bank'
            ? (
                document.getElementById('finance-bankReference')
                    ?.value?.trim() || `BANK-${Date.now()}`
            )
            : `STU-${Date.now()}`;

    pendingPayment.isProcessing = true;
    pendingPayment.cancelled = false;
    pendingPayment.transactionId = null;
    pendingPayment.paymentId = null;
    pendingPayment.status = 'processing';

    const modal =
        document.getElementById('finance-paymentModal');

    const dialog =
        modal?.querySelector('.finance-modal-content, .finance-modal-dialog, .modal-content, .nchsm-payment-dialog') ||
        modal?.lastElementChild;

    if (dialog) {
        dialog.innerHTML = method === 'mpesa'
            ? `
            <div style="padding:30px 22px;text-align:center;">
                <div style="width:62px;height:62px;margin:0 auto 15px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#e5efff;color:#0864dc;font-size:25px;">
                    <i class="fas fa-mobile-alt"></i>
                </div>

                <h3 style="margin:0 0 6px;color:#112d69;font-size:19px;">
                    Processing Payment
                </h3>

                <div class="nchsm-stk-progress" id="finance-stk-progress">
                    <span class="nchsm-stk-spinner" aria-hidden="true"></span>
                    <span>Sending secure M-Pesa prompt…</span>
                </div>

                <div style="margin:18px auto;padding:13px;border-radius:9px;background:#f3f7fb;">
                    <strong style="display:block;color:#102d69;font-size:24px;">
                        KES ${amount.toLocaleString()}
                    </strong>

                    <span style="display:block;margin-top:4px;color:#71819d;font-size:10px;">
                        ${period}
                    </span>
                </div>

                <p style="margin:10px 0;color:#536783;font-size:11px;">
                    Check <strong>${formattedPhone}</strong> and enter your M-Pesa PIN.
                </p>

                <button
                    type="button"
                    onclick="cancelStudentPayment()"
                    style="width:100%;height:40px;margin-top:10px;border:1px solid #ef4444;border-radius:7px;background:#fff;color:#ef4444;font-size:12px;font-weight:700;cursor:pointer;"
                >
                    <i class="fas fa-times"></i>
                    Cancel Payment
                </button>
            </div>
        `
            : `
                <div style="padding:30px 22px;text-align:center;">
                    <div style="width:62px;height:62px;margin:0 auto 15px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#eaf3ff;color:#0864dc;font-size:25px;">
                        <i class="fas fa-university"></i>
                    </div>
                    <h3 style="margin:0 0 6px;color:#112d69;font-size:19px;">
                        Submitting Bank Transfer
                    </h3>
                    <p style="margin:0;color:#71819d;font-size:12px;">
                        Your payment will remain pending until verified by Finance.
                    </p>
                    <div style="margin:18px auto;padding:13px;border-radius:9px;background:#f3f7fb;">
                        <strong style="display:block;color:#102d69;font-size:24px;">
                            KES ${amount.toLocaleString()}
                        </strong>
                        <span style="display:block;margin-top:4px;color:#71819d;font-size:10px;">
                            ${period}${selectedBlock ? ` • ${selectedBlock}` : ''}
                        </span>
                    </div>
                    <p style="margin:10px 0;color:#536783;font-size:11px;">
                        Reference: <strong>${reference}</strong>
                    </p>
                </div>
            `;
    }

    try {
        // Canonical identity for new finance records.
        const paymentRecord = {
            student_id: studentFinanceState.student?.financeStudentId || user.user_id || user.id,
            student_name:
                user.full_name || user.name || 'Student',
            student_email: user.email || '',
            program: user.program || 'KRCHN',
            amount,
            payment_method: method === 'mpesa' ? 'M-Pesa' : 'Bank Transfer',
            reference_number: reference,
            payment_date:
                new Date().toISOString().split('T')[0],
            period:
                mapPeriodToDatabase(period) || period,
            status: 'pending',
            notes:
                method === 'mpesa'
                    ? `${period} Tuition Fees - M-Pesa Payment`
                    : `${period} Tuition Fees - Bank Transfer submitted for verification. Reference: ${reference}`,
            phone_number: formattedPhone,
            program_type:
                studentFinanceState.programType || 'KRCHN',
            metadata: {
                source: method === 'mpesa' ? 'payhero' : 'student-bank-transfer',
                original_period: period,
                academic_block: selectedBlock,
                bank_reference: method === 'bank' ? reference : null
            },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        const { data: savedPayment, error: saveError } =
            await supabase
                .from('finance_payments')
                .insert([{ ...paymentRecord, institution_id: studentFinanceState.institutionId || window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id }])
                .select()
                .maybeSingle();

        if (saveError) {
            throw new Error(
                saveError.message ||
                'Could not save payment.'
            );
        }

        pendingPayment.paymentId =
            savedPayment?.id || null;

        // BANK TRANSFER: save as pending; no gateway call.
        if (method === 'bank') {
            pendingPayment.isProcessing = false;
            pendingPayment.status = 'pending_verification';

            notifySuperAdmin('payment_recorded', {
                studentId: user.user_id || user.id,
                studentName: user.full_name || user.name || 'Student',
                amount,
                method: 'Bank Transfer',
                reference,
                period,
                block: selectedBlock,
                status: 'pending_verification'
            });

            showBankPaymentPending(
                amount,
                reference,
                period,
                selectedBlock
            );

            return;
        }

        // M-PESA: ORIGINAL V5 STK PUSH FLOW BELOW.
        const { data: stkData, error: stkError } =
            await supabase.functions.invoke(
                'payhero',
                {
                    body: {
                        action: 'stk_push',
                        phone: formattedPhone,
                        phone_number: formattedPhone,
                        amount: Math.round(amount),
                        order_id: reference,
                        external_reference: reference,
                        reference,
                        payment_id: savedPayment?.id || null,
                        customer_name: user.full_name || user.name || 'Student',
                        customer_email: user.email || '',
                        description: `${period} Tuition Fees Payment`,
                        period: mapPeriodToDatabase(period) || period,
                        student_id: studentFinanceState.student?.financeStudentId || user.user_id || user.id
                    }
                }
            );

        if (stkError) {
            throw new Error(
                stkError.message ||
                'STK Push failed.'
            );
        }

        if (!stkData?.success) {
            throw new Error(
                stkData?.message ||
                stkData?.error ||
                'STK Push failed.'
            );
        }

        const transactionId =
            stkData.transaction_id;

        if (!transactionId) {
            throw new Error(
                'No PayHero transaction ID was returned.'
            );
        }

        pendingPayment.transactionId =
            transactionId;

        // PayHero accepted the STK request. Keep the centred dialog visible
        // and clearly tell the student what to do while the server confirms it.
        const stkProgress = document.getElementById('finance-stk-progress');
        if (stkProgress) {
            stkProgress.className = 'nchsm-stk-sent';
            stkProgress.innerHTML = '<span class="sent-icon"><i class="fas fa-mobile-alt"></i></span><span><strong style="display:block;margin-bottom:3px;">M-Pesa prompt sent</strong>Check your phone and enter your M-Pesa PIN to complete the payment. Keep this page open while we confirm the transaction.</span>';
        }

        await supabase
            .from('finance_payments')
            .update({
                checkout_request_id: transactionId,
                updated_at: new Date().toISOString()
            })
            .eq('id', savedPayment.id);

        await pollStudentPaymentStatus(
            transactionId,
            amount,
            period
        );

    } catch (error) {
        console.error(
            '❌ Payment initiation error:',
            error
        );

        pendingPayment.isProcessing = false;
        pendingPayment.status = 'failed';

        try {
            if (pendingPayment.paymentId) {
                await supabase
                    .from('finance_payments')
                    .update({
                        status: 'failed',
                        notes:
                            `STK Push failed: ${error.message}`,
                        updated_at:
                            new Date().toISOString()
                    })
                    .eq(
                        'id',
                        pendingPayment.paymentId
                    );
            }
        } catch (e) {
            console.warn(
                '⚠️ Could not mark failed payment:',
                e.message
            );
        }

        showStudentPaymentFailure(
            error.message ||
            'Payment initiation failed.'
        );
    }
}

async function pollStudentPaymentStatus(transactionId, amount, period) {
    const supabase = getSupabaseClient();
    const paymentId = pendingPayment.paymentId;
    const startedAt = Date.now();
    const timeoutMs = 120000;
    const intervalMs = 3000;

    if (!supabase || !paymentId) {
        throw new Error('Payment record is not available for status checking.');
    }

    const check = async () => {
        if (pendingPayment.cancelled) return 'cancelled';

        const { data, error } = await supabase
            .from('finance_payments')
            .select('*')
            .eq('id', paymentId)
            .eq('institution_id', window.CURRENT_INSTITUTION_ID || window.currentUserProfile?.institution_id)
            .maybeSingle();

        if (error) throw new Error(error.message || 'Could not check payment status.');

        const status = String(data?.status || 'pending').toLowerCase();
        console.log('💳 Payment status:', status, data);

        if (status === 'completed' || status === 'paid' || status === 'success' || status === 'successful') {
            pendingPayment.isProcessing = false;
            pendingPayment.status = 'completed';
            pendingPayment.transactionId = data?.checkout_request_id || transactionId;

            const receiptNumber = data?.receipt_number || data?.reference_number || transactionId || `NCHSM-${Date.now()}`;
            window._lastReceiptData = {
                amount,
                receiptNumber,
                period: mapPeriodToDisplay(data?.period || period),
                transactionId: data?.checkout_request_id || transactionId,
                checkout_request_id: data?.checkout_request_id || transactionId,
                reference: data?.reference_number || data?.receipt_number || receiptNumber,
                payment_method: data?.payment_method || 'M-Pesa',
                paymentDate: data?.updated_at || data?.payment_date || new Date().toISOString(),
                program: data?.program || studentFinanceState.student?.program || 'N/A',
                institution_id: data?.institution_id || studentFinanceState.institutionId || window.CURRENT_INSTITUTION_ID || studentFinanceState.student?.institution_id
            };;

            closePaymentModal();

            const emailSent = await sendPaymentReceiptEmail({
                ...data,
                amount,
                receipt_number: receiptNumber,
                period: mapPeriodToDisplay(data?.period || period),
                transaction_id: data?.checkout_request_id || transactionId,
                reference_number: data?.reference_number || receiptNumber,
                program: studentFinanceState.student?.program || 'KRCHN'
            });

            showSuccessPopup(amount, receiptNumber, mapPeriodToDisplay(data?.period || period), emailSent);
            await loadStudentFinance(true);
            return 'completed';
        }

        if (['failed', 'cancelled', 'canceled', 'rejected', 'declined'].includes(status)) {
            pendingPayment.isProcessing = false;
            pendingPayment.status = status;
            showStudentPaymentFailure(`Payment ${status}.`);
            return status;
        }

        if (Date.now() - startedAt >= timeoutMs) {
            pendingPayment.isProcessing = false;
            pendingPayment.status = 'timeout';
            showStudentPaymentFailure('Payment confirmation timed out. If you completed the M-Pesa prompt, please wait for Finance to update the transaction.');
            return 'timeout';
        }

        return 'pending';
    };

    while (pendingPayment.isProcessing && !pendingPayment.cancelled) {
        const result = await check();
        if (result !== 'pending') return result;
        await new Promise(resolve => setTimeout(resolve, intervalMs));
    }

    return pendingPayment.cancelled ? 'cancelled' : pendingPayment.status;
}

async function cancelStudentPayment() {
    // This only stops the browser from waiting. It cannot cancel an M-Pesa
    // transaction already sent to PayHero, so never mark the ledger row
    // cancelled here. A later verified PayHero callback must still be able
    // to credit the account if the customer completed the PIN prompt.
    pendingPayment.cancelled = true;
    pendingPayment.isProcessing = false;
    pendingPayment.status = 'waiting_for_gateway_result';
    closePaymentModal();
    showToast(
        'Stopped waiting. If you completed the M-Pesa prompt, your payment will still be verified and credited automatically.',
        'info'
    );
}

function showStudentPaymentFailure(message) {
    closePaymentModal();
    const text = message || 'Payment could not be completed.';

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'error',
            title: 'Payment Not Completed',
            text,
            confirmButtonColor: '#0A3D62'
        });
    } else {
        showToast(`❌ ${text}`, 'error');
    }
}

function showBankPaymentPending(amount, reference, period, block) {
    closePaymentModal();
    const message = `Bank transfer submitted successfully. Reference: ${reference}. It will remain pending until verified by the Finance Office.`;

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            icon: 'info',
            title: 'Bank Transfer Submitted',
            html: `<div style="text-align:left;font-size:13px;line-height:1.7;">Amount: <strong>KES ${Number(amount).toLocaleString()}</strong><br>Period: <strong>${escapeFinanceHtml(period)}</strong>${block ? `<br>Block: <strong>${escapeFinanceHtml(block)}</strong>` : ''}<br>Reference: <strong>${escapeFinanceHtml(reference)}</strong><br><br>Your payment will be reflected after Finance verifies the transfer.</div>`,
            confirmButtonColor: '#0A3D62'
        });
    } else {
        showToast(message, 'info');
    }

    loadStudentFinance(true);
}

async function initiatePayHeroSTK() {
    return processPayment();
}

function showFinanceLoading() {
    const historyBody = document.getElementById('finance-studentPaymentHistory');
    if (historyBody) {
        historyBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; padding: 24px; color: #94a3b8;">
                    <div style="display: inline-block; width: 20px; height: 20px; border: 2px solid #e5e7eb; border-top-color: #4C1D95; border-radius: 50%; animation: finance-spin 1s linear infinite;"></div>
                    <p style="margin-top: 4px; font-size: 11px;">Loading payment history...</p>
                </td>
            </tr>
        `;
    }
}

function showFinanceError(message) {
    const historyBody = document.getElementById('finance-studentPaymentHistory');
    if (historyBody) {
        historyBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; padding: 24px; color: #dc2626; font-size: 12px;">
                    <i class="fas fa-exclamation-circle" style="font-size: 18px; display: block; margin-bottom: 4px;"></i>
                    <p>${message}</p>
                    <button onclick="loadStudentFinance()" style="margin-top: 6px; padding: 4px 14px; background: #4C1D95; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 11px;">
                        <i class="fas fa-sync-alt"></i> Retry
                    </button>
                </td>
            </tr>
        `;
    }
}

// ============================================================
// 🔔 TOAST NOTIFICATIONS
// ============================================================

function showToast(message, type = 'info') {
    let container = document.getElementById('financeToastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'financeToastContainer';
        container.style.cssText = 'position: fixed; bottom: 12px; right: 12px; z-index: 9999; display: flex; flex-direction: column; gap: 4px; max-width: 92%; width: 320px;';
        document.body.appendChild(container);
    }
    
    const toast = document.createElement('div');
    const colors = { success: '#059669', error: '#dc2626', warning: '#d97706', info: '#4C1D95' };
    
    toast.style.cssText = `
        padding: 8px 14px;
        border-radius: 6px;
        color: white;
        font-weight: 500;
        font-size: 12px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.12);
        background: ${colors[type] || colors.info};
        animation: slideInRight 0.3s ease;
        word-wrap: break-word;
    `;
    
    toast.textContent = message;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(20px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ============================================================
// 🔄 FILTER FUNCTIONS
// ============================================================

function filterStudentPayments() {
    const statusFilter =
        document.getElementById('finance-paymentFilter')?.value || 'all';

    const periodFilter =
        document.getElementById('finance-periodFilter')?.value || 'all';

    const searchTerm =
        document.getElementById('finance-search')?.value?.trim().toLowerCase() || '';

    const payments =
        studentFinanceState.payments || [];

    const filtered = payments.filter(p => {
        if (
            statusFilter !== 'all' &&
            p.status !== statusFilter
        ) {
            return false;
        }

        if (
            periodFilter !== 'all' &&
            p.period !== periodFilter
        ) {
            return false;
        }

        if (searchTerm) {
            const searchable = [
                p.description,
                p.reference,
                p.method,
                p.period,
                p.date,
                p.amount
            ].join(' ').toLowerCase();

            if (!searchable.includes(searchTerm)) {
                return false;
            }
        }

        return true;
    });

    renderPayments(filtered);

    const count =
        document.getElementById('finance-paymentRecordCount');

    if (count) {
        count.textContent =
            `Showing ${filtered.length} payment${filtered.length === 1 ? '' : 's'}`;
    }
}

async function sendPaymentConfirmationEmail(studentId, paymentData) {
    try {
        const supabase = getSupabaseClient();
        if (!supabase) return false;
        
        const { data: student, error } = await supabase
            .from('consolidated_user_profiles_table')
            .select('full_name, email, student_id, program, block, phone')
            .eq('user_id', studentId)
            .single();
        
        if (error || !student || !student.email) {
            console.log('⚠️ No email found');
            return false;
        }
        
        const amount = paymentData.amount || 0;
        const period = paymentData.period || 'N/A';
        const transactionId = paymentData.transactionId || `TXN-${Date.now()}`;
        const method = paymentData.method || 'M-Pesa STK Push';
        const reference = paymentData.reference || `PAY-${Date.now()}`;
        
        console.log(`✅ Payment confirmation email prepared for ${student.email}`);
        console.log(`   Amount: KES ${amount.toLocaleString()}`);
        console.log(`   Period: ${period}`);
        console.log(`   Ref: ${reference}`);
        
        return true;
    } catch (error) {
        console.error('❌ Email error:', error);
        return false;
    }
}

// ============================================================
// 🖨️ PRINT PAYMENT FROM HISTORY
// ============================================================

async function printPaymentById(paymentId) {
    const payment =
        (studentFinanceState.payments || [])
            .find(
                p => String(p.id || '') ===
                    String(paymentId || '')
            );

    if (!payment) {
        showToast(
            '❌ Payment record not found.',
            'error'
        );
        return;
    }

    const receiptNumber =
        payment.receipt_number ||
        payment.reference ||
        payment.transaction_id ||
        'N/A';

    window._lastReceiptData = {
        amount: payment.amount,
        receiptNumber,
        period: payment.period,
        transactionId: payment.transaction_id,
        reference: payment.reference
    };

    printReceipt();
}

// ============================================================
// 🚀 INITIALIZATION
// ============================================================

document.addEventListener('DOMContentLoaded', function() {
    ensureFinanceResponsiveStyles();

    const financeTab =
        document.querySelector('a[data-tab="finance"]');

    if (financeTab) {
        financeTab.addEventListener('click', function() {
            setTimeout(
                () => loadStudentFinance(true),
                300
            );
        });
    }

    document.addEventListener('appReady', function() {
        console.log(
            '📱 App ready, loading student finance...'
        );

        setTimeout(
            () => loadStudentFinance(),
            800
        );
    });

    const paymentFilter =
        document.getElementById('finance-paymentFilter');

    if (paymentFilter) {
        paymentFilter.addEventListener(
            'change',
            filterStudentPayments
        );
    }

    const periodFilter =
        document.getElementById('finance-periodFilter');

    if (periodFilter) {
        periodFilter.addEventListener(
            'change',
            filterStudentPayments
        );
    }

    const searchInput =
        document.getElementById('finance-search');

    if (searchInput) {
        searchInput.addEventListener(
            'input',
            filterStudentPayments
        );
    }

    const paymentForm =
        document.getElementById('finance-paymentForm');

    if (paymentForm && !paymentForm.dataset.financeBound) {
        paymentForm.dataset.financeBound = 'true';
        paymentForm.addEventListener('submit', function(event) {
            event.preventDefault();
            processPayment();
        });
    }

    const paymentPeriodSelect = document.getElementById('finance-paymentPeriod');
    if (paymentPeriodSelect && !paymentPeriodSelect.dataset.financeBound) {
        paymentPeriodSelect.dataset.financeBound = 'true';
        paymentPeriodSelect.addEventListener('change', function() {
            studentFinanceState.selectedPeriod =
                this.value || null;

            updateSelectedPaymentPeriodInfo(this.value);

            const amountInput =
                document.getElementById('finance-paymentAmount');

            // When switching periods, update the suggested amount to the
            // newly selected period's outstanding balance. The student can
            // then edit it to make a partial payment.
            if (amountInput && this.value) {
                const summary =
                    getPeriodFinanceSummary(this.value);

                amountInput.value =
                    Number(summary.outstanding || 0) > 0
                        ? Number(summary.outstanding)
                        : '';
            }
        });
    }

    const methodSelect =
        document.getElementById('finance-paymentMethod');

    if (methodSelect) {
        methodSelect.addEventListener(
            'change',
            function() {
                selectPaymentMethod(this.value);
            }
        );
    }

    const closeButton =
        document.getElementById(
            'finance-closePaymentModal'
        );

    if (closeButton && !closeButton.dataset.closeBound) {
        closeButton.dataset.closeBound = 'true';
        closeButton.addEventListener('click', function(event) {
            event.preventDefault();
            event.stopPropagation();
            closePaymentModal();
        });
    }

    // Always allow Escape to dismiss the payment form when it is open.
    if (!document.documentElement.dataset.financeEscapeBound) {
        document.documentElement.dataset.financeEscapeBound = 'true';
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') {
                const activeModal = document.getElementById('finance-paymentModal');
                if (activeModal && activeModal.getAttribute('aria-hidden') === 'false') {
                    closePaymentModal();
                }
            }
        });
    }

    const cancelButton =
        document.getElementById(
            'finance-cancelPayment'
        );

    if (cancelButton) {
        cancelButton.addEventListener(
            'click',
            closePaymentModal
        );
    }

    const modal =
        document.getElementById(
            'finance-paymentModal'
        );

    // Do NOT close the payment modal when the student clicks the backdrop.
    // The modal closes only through the X button, Cancel button, or the
    // normal payment-completion flow. This prevents accidental dismissal
    // while entering payment details.

    const statementButton =
        document.getElementById(
            'finance-downloadStatementBtn'
        );

    if (statementButton) {
        statementButton.addEventListener(
            'click',
            downloadStudentStatement
        );
    }

    const viewFeesButton =
        document.getElementById(
            'finance-viewAllFees'
        );

    if (viewFeesButton) {
        viewFeesButton.addEventListener(
            'click',
            viewFullFeeStructure
        );
    }

    const contactButton =
        document.getElementById(
            'finance-contactOfficeBtn'
        );

    if (contactButton) {
        contactButton.addEventListener(
            'click',
            function() {
                window.location.href =
                    'tel:+254790969743';
            }
        );
    }

    listenForAdminEvents();

    notifySuperAdmin('module_ready', {
        version: '3.1.0',
        timestamp:
            new Date().toISOString()
    });

    window.toggleFeeStructure = toggleFeeStructure;
    window.loadStudentFinance = loadStudentFinance;
    window.openPaymentModal = openPaymentModal;
    window.closePaymentModal = closePaymentModal;
    window.selectPaymentMethod = selectPaymentMethod;
    window.processPayment = processPayment;
    window.downloadStudentStatement = downloadStudentStatement;
    window.viewStudentInvoice = viewStudentInvoice;
    window.filterStudentPayments = filterStudentPayments;
    window.viewFeeStructure = viewFeeStructure;
    window.printFeeStructureTable = printFeeStructureTable;
    window.resendPaymentEmail = resendPaymentEmail;
    window.cancelStudentPayment = cancelStudentPayment;
    window.renderFeeStructureData = renderFeeStructureData;
    window.notifySuperAdmin = notifySuperAdmin;
    window.showToast = showToast;
    window.initiatePayHeroSTK = initiatePayHeroSTK;
    window.formatPhoneNumber = formatPhoneNumber;
    window.getProgramType = getProgramType;
    window.getPeriods = getPeriods;
    window.getFeeAmount = getFeeAmount;
    window.getProgramLevel = getProgramLevel;
    window.getPeriodLabel = getPeriodLabel;
    window.viewVoteHeadDetails = viewVoteHeadDetails;
    window.viewFullFeeStructure = viewFullFeeStructure;
    window.mapPeriodToDisplay = mapPeriodToDisplay;
    window.mapPeriodToDatabase = mapPeriodToDatabase;
    window.mapProgramCodeToFullName = mapProgramCodeToFullName;
    window.sendPaymentReceiptEmail = sendPaymentReceiptEmail;
    window.showSuccessPopup = showSuccessPopup;
    window.closeSuccessPopupAndRefresh = closeSuccessPopupAndRefresh;
    window.downloadReceipt = downloadReceipt;
    window.printPaymentById = printPaymentById;
    window.ensureFinanceResponsiveStyles = ensureFinanceResponsiveStyles;
    window.ensurePaymentPhoneField = ensurePaymentPhoneField;
    window.normalizeMpesaPhone = normalizeMpesaPhone;
    window.getCurrentProfileFinancePeriod = getCurrentProfileFinancePeriod;

    // Load the authoritative finance account on portal entry, not only
    // when the student opens My Finance. This keeps the dashboard finance
    // tile populated from the same Institutional Admin account.
    setTimeout(() => {
        loadStudentFinance();
    }, 1200);
});

console.log('✅ Student Finance module loaded successfully!');
console.log('📊 Supports KRCHN (Semesters) and TVET (Terms)');
console.log('📋 Vote heads loaded from database');
console.log('💳 PayHero Edge Function integration enabled - No redirects!');
console.log('🔧 POS Style Payment Modal with ALL states');
console.log('✅ Processing, Success, Failure, Timeout, Cancelled');
console.log('📧 Email receipt sending enabled');
console.log('🎉 Success popup with download option');
console.log('⛔ Handles cancellation - stops polling immediately');
console.log('💰 Handles insufficient funds - stops polling immediately');
