from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image, ImageDraw, ImageFont
import os
import textwrap

ROOT = r"C:\Users\ARPIT\Desktop\FIXUP"
ASSET = os.path.join(ROOT, "report_assets")
os.makedirs(ASSET, exist_ok=True)
LOGO = r"C:\Users\ARPIT\Downloads\KIET-Logo.png"
OUT = os.path.join(ROOT, "Fixup_Project_Report.docx")

def font_path():
    candidates = [
        r"C:\Windows\Fonts\times.ttf",
        r"C:\Windows\Fonts\timesbd.ttf",
        r"C:\Windows\Fonts\arial.ttf",
    ]
    return next((p for p in candidates if os.path.exists(p)), None)

def draw_box(draw, box, title, lines=(), fill="#F5F8FC", outline="#17365D"):
    draw.rounded_rectangle(box, radius=18, fill=fill, outline=outline, width=4)
    fp = font_path()
    title_font = ImageFont.truetype(fp, 34) if fp else None
    body_font = ImageFont.truetype(fp, 26) if fp else None
    x1, y1, x2, y2 = box
    draw.text(((x1+x2)/2, y1+20), title, fill="#17365D", font=title_font, anchor="ma")
    y = y1 + 72
    for line in lines:
        draw.text(((x1+x2)/2, y), line, fill="#1F2937", font=body_font, anchor="ma")
        y += 38

def arrow(draw, start, end):
    draw.line([start, end], fill="#475569", width=5)
    import math
    x1,y1=start; x2,y2=end
    angle=math.atan2(y2-y1,x2-x1)
    size=16
    pts=[(x2,y2),
         (x2-size*math.cos(angle-0.55), y2-size*math.sin(angle-0.55)),
         (x2-size*math.cos(angle+0.55), y2-size*math.sin(angle+0.55))]
    draw.polygon(pts, fill="#475569")

def make_diagrams():
    fp = font_path()
    title_font = ImageFont.truetype(fp, 38) if fp else None

    # Architecture
    im=Image.new("RGB",(1600,900),"white"); d=ImageDraw.Draw(im)
    d.text((800,35),"FIXUP SYSTEM ARCHITECTURE",fill="#17365D",font=title_font,anchor="ma")
    draw_box(d,(500,120,1100,260),"Presentation Layer",["HTML pages, responsive CSS"])
    draw_box(d,(500,320,1100,460),"Application / API Layer",["Express routes and controllers"])
    draw_box(d,(150,560,650,710),"Persistent JSON Store",["bookings, users, providers"])
    draw_box(d,(950,560,1450,710),"External Services",["Maps, email, demo payment"])
    arrow(d,(800,260),(800,320)); arrow(d,(800,460),(400,560)); arrow(d,(800,460),(1200,560))
    im.save(os.path.join(ASSET,"architecture.png"))

    # ER
    im=Image.new("RGB",(1600,900),"white"); d=ImageDraw.Draw(im)
    d.text((800,35),"CONCEPTUAL ENTITY RELATIONSHIP DIAGRAM",fill="#17365D",font=title_font,anchor="ma")
    boxes=[
        ((70,150,430,360),"CUSTOMER",["customer_id","name","phone","address"]),
        ((615,150,985,360),"BOOKING",["booking_id","customer_id","provider_id","status"]),
        ((1170,150,1530,360),"PROVIDER",["provider_id","category","city","status"]),
        ((350,520,760,760),"SERVICE",["service_id","name","category","base_price"]),
        ((880,520,1280,760),"REVIEW / INVOICE",["rating","items","total","payment_status"]),
    ]
    for b,t,l in boxes: draw_box(d,b,t,l)
    arrow(d,(430,255),(615,255)); arrow(d,(985,255),(1170,255))
    arrow(d,(615,360),(555,520)); arrow(d,(985,360),(1080,520))
    im.save(os.path.join(ASSET,"er_diagram.png"))

    # DFD0
    im=Image.new("RGB",(1600,900),"white"); d=ImageDraw.Draw(im)
    d.text((800,35),"DATA FLOW DIAGRAM - LEVEL 0",fill="#17365D",font=title_font,anchor="ma")
    draw_box(d,(100,350,420,510),"Customer",["service request","location"])
    draw_box(d,(1180,350,1500,510),"Provider",["job response","invoice"])
    draw_box(d,(580,300,1020,560),"0.0 FIXUP\nSYSTEM",["authentication","dispatch","bookings","payments"])
    arrow(d,(420,400),(580,400)); arrow(d,(1020,400),(1180,400))
    im.save(os.path.join(ASSET,"dfd0.png"))

    # DFD1
    im=Image.new("RGB",(1600,900),"white"); d=ImageDraw.Draw(im)
    d.text((800,35),"DATA FLOW DIAGRAM - LEVEL 1",fill="#17365D",font=title_font,anchor="ma")
    ps=[
        ((80,180,390,330),"1.0 Authentication"),
        ((450,180,760,330),"2.0 Search / Booking"),
        ((820,180,1130,330),"3.0 Emergency Dispatch"),
        ((1190,180,1500,330),"4.0 Job Lifecycle"),
        ((450,500,760,650),"5.0 Invoice / Demo Pay"),
        ((820,500,1130,650),"6.0 Review / Rating"),
    ]
    for b,t in ps: draw_box(d,b,t)
    arrow(d,(390,255),(450,255)); arrow(d,(760,255),(820,255)); arrow(d,(1130,255),(1190,255))
    arrow(d,(1190,330),(760,500)); arrow(d,(760,575),(820,575))
    im.save(os.path.join(ASSET,"dfd1.png"))

    # Use case
    im=Image.new("RGB",(1600,900),"white"); d=ImageDraw.Draw(im)
    d.text((800,35),"USE CASE DIAGRAM",fill="#17365D",font=title_font,anchor="ma")
    draw_box(d,(70,300,360,480),"Customer",["request","track","pay"])
    draw_box(d,(1190,300,1480,480),"Provider",["accept","update","invoice"])
    draw_box(d,(520,120,1080,760),"Fixup System",["Register / Login","Search Services","Create Booking","Emergency Dispatch","Complete Job","Submit Review"])
    arrow(d,(360,390),(520,390)); arrow(d,(1190,390),(1080,390))
    im.save(os.path.join(ASSET,"use_case.png"))

make_diagrams()

def set_cell_shading(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = tcPr.find(qn('w:shd'))
    if shd is None:
        shd = OxmlElement('w:shd')
        tcPr.append(shd)
    shd.set(qn('w:fill'), fill)

def set_cell_margins(cell, top=80, start=80, bottom=80, end=80):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcMar = tcPr.first_child_found_in("w:tcMar")
    if tcMar is None:
        tcMar = OxmlElement('w:tcMar')
        tcPr.append(tcMar)
    for m, val in (('top',top),('start',start),('bottom',bottom),('end',end)):
        node = tcMar.find(qn('w:'+m))
        if node is None:
            node = OxmlElement('w:'+m)
            tcMar.append(node)
        node.set(qn('w:w'), str(val))
        node.set(qn('w:type'), 'dxa')

def set_repeat_table_header(row):
    trPr = row._tr.get_or_add_trPr()
    tblHeader = OxmlElement('w:tblHeader')
    tblHeader.set(qn('w:val'), "true")
    trPr.append(tblHeader)

doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(1)
sec.bottom_margin = Inches(1)
sec.left_margin = Inches(1.5)
sec.right_margin = Inches(1)
sec.header_distance = Inches(.35)
sec.footer_distance = Inches(.35)
sec.different_first_page_header_footer = True

styles = doc.styles
normal = styles['Normal']
normal.font.name = 'Times New Roman'
normal.font.size = Pt(12)
normal.paragraph_format.line_spacing = 1.5
normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
normal.paragraph_format.space_after = Pt(6)

for name in ('Title','Subtitle','Heading 1','Heading 2','Heading 3'):
    st = styles[name]
    st.font.name = 'Times New Roman'

styles['Heading 1'].font.size = Pt(14)
styles['Heading 1'].font.bold = True
styles['Heading 1'].font.color.rgb = RGBColor(23,54,93)
styles['Heading 1'].paragraph_format.space_before = Pt(0)
styles['Heading 1'].paragraph_format.space_after = Pt(12)
styles['Heading 1'].paragraph_format.keep_with_next = True

# Header/footer
header = sec.header
hp = header.paragraphs[0]
hp.text = "FIXUP PROJECT REPORT"
hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
for r in hp.runs:
    r.font.name='Times New Roman'; r.font.size=Pt(9); r.font.color.rgb=RGBColor(100,116,139)
footer = sec.footer
fp = footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = fp.add_run("Department of Computer Applications | KIET Deemed to be University   |   ")
run.font.name='Times New Roman'; run.font.size=Pt(9); run.font.color.rgb=RGBColor(100,116,139)
fldChar1 = OxmlElement('w:fldChar'); fldChar1.set(qn('w:fldCharType'), 'begin')
instrText = OxmlElement('w:instrText'); instrText.set(qn('xml:space'), 'preserve'); instrText.text = ' PAGE '
fldChar2 = OxmlElement('w:fldChar'); fldChar2.set(qn('w:fldCharType'), 'end')
r = fp.add_run()
r._r.append(fldChar1); r._r.append(instrText); r._r.append(fldChar2)

def add_body(text, bold_prefix=None):
    p=doc.add_paragraph()
    p.alignment=WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.line_spacing=1.5
    p.paragraph_format.space_after=Pt(6)
    if bold_prefix and text.startswith(bold_prefix):
        r=p.add_run(bold_prefix); r.bold=True
        p.add_run(text[len(bold_prefix):])
    else:
        p.add_run(text)
    return p

def add_bullets(items):
    for item in items:
        p=doc.add_paragraph(style='List Bullet')
        p.paragraph_format.line_spacing=1.5
        p.paragraph_format.left_indent=Inches(.25)
        p.paragraph_format.first_line_indent=Inches(-.18)
        p.paragraph_format.space_after=Pt(3)
        p.add_run(item)

def add_heading(text):
    doc.add_heading(text, level=1)

def add_table(headers, rows, widths=None):
    table=doc.add_table(rows=1, cols=len(headers))
    table.alignment=WD_TABLE_ALIGNMENT.CENTER
    table.style='Table Grid'
    hdr=table.rows[0]
    set_repeat_table_header(hdr)
    for i,h in enumerate(headers):
        c=hdr.cells[i]; c.text=h; set_cell_shading(c,'17365D')
        c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
        set_cell_margins(c)
        for p in c.paragraphs:
            p.alignment=WD_ALIGN_PARAGRAPH.CENTER
            for r in p.runs:
                r.font.name='Times New Roman'; r.font.size=Pt(11); r.bold=True; r.font.color.rgb=RGBColor(255,255,255)
    for ri,row in enumerate(rows):
        cells=table.add_row().cells
        for i,v in enumerate(row):
            cells[i].text=str(v)
            set_cell_margins(cells[i])
            if ri%2==1: set_cell_shading(cells[i],'EDF2F7')
            for p in cells[i].paragraphs:
                p.alignment=WD_ALIGN_PARAGRAPH.LEFT
                p.paragraph_format.line_spacing=1.0
                for r in p.runs:
                    r.font.name='Times New Roman'; r.font.size=Pt(11)
    if widths:
        for row in table.rows:
            for i,w in enumerate(widths):
                row.cells[i].width=Inches(w)
    doc.add_paragraph().paragraph_format.space_after=Pt(0)
    return table

def add_image(path, width=6.2, caption=None):
    if os.path.exists(path):
        p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(path,width=Inches(width))
        if caption:
            c=doc.add_paragraph(caption)
            c.alignment=WD_ALIGN_PARAGRAPH.CENTER
            c.paragraph_format.line_spacing=1.0
            c.runs[0].italic=True
            c.runs[0].font.size=Pt(11)

def page_break():
    doc.add_page_break()

page_count=0
def start_page(title):
    global page_count
    page_count += 1
    add_heading(title)

# 1 Cover
if os.path.exists(LOGO):
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.add_run().add_picture(LOGO,width=Inches(2.2))
p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
r=p.add_run("FIXUP\nON-DEMAND HOME SERVICES PLATFORM"); r.bold=True; r.font.name='Times New Roman'; r.font.size=Pt(16)
p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
r=p.add_run("A PROJECT REPORT"); r.bold=True; r.font.name='Times New Roman'; r.font.size=Pt(14)
for text,size in [("for",12),("Front End Web Development (26CA205PCB)",14),("Academic Session 2026-27",12),("Submitted by",12),
                  ("Arpit Singh",12),("(Email ID: __________________)",12),("Arjun Singh",12),("(Email ID: __________________)",12),("Aayush Kumar",12),
                  ("(Email ID: __________________)",12),("Master of Computer Applications (MCA)",14),("Under the Supervision of",12),
                  ("Mrs. Mahima Tayal",12),("Department of Computer Applications",12),
                  ("KIET Deemed to be University",13),("Delhi-NCR, Ghaziabad, Uttar Pradesh-201206",12)]:
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after=Pt(0)
    rr=p.add_run(text); rr.font.name='Times New Roman'; rr.font.size=Pt(size)
    if size>=14: rr.bold=True
page_break()

# 2 Certificate
start_page("CERTIFICATE")
add_body("This is to certify that Arpit Singh, Arjun Singh and Aayush Kumar, students of Master of Computer Applications (MCA), have successfully completed the project work entitled “Fixup – On-Demand Home Services Platform” as part of the course Front End Web Development (26CA205PCB) during academic session 2026-27, under the supervision and guidance of Mrs. Mahima Tayal, Department of Computer Applications, KIET Deemed to be University, Delhi-NCR, Ghaziabad.")
add_body("To the best of our knowledge, the work presented in this report is based on the students' sincere efforts and project learning.")
add_body("Supervisor's Name: Mrs. Mahima Tayal")
add_body("Designation: __________________________________")
add_body("Signature of Supervisor: _________________________")
add_body("Date: _________________________________________")
add_body("Head of Department: ______________________________")
add_body("Signature: ______________________________________")
page_break()

# 3
start_page("ACKNOWLEDGEMENT")
add_body("The successful completion of this project would not have been possible without guidance, support and encouragement. We express our sincere gratitude to our project supervisor Mrs. Mahima Tayal for her continuous guidance and valuable suggestions throughout the development of Fixup.")
add_body("We are thankful to the faculty and department of Computer Applications, KIET Deemed to be University, for providing the academic environment and support necessary to complete this work.")
add_body("We also acknowledge our families and friends for their motivation and encouragement. We thank all members of the team for their cooperation and contribution to design, development, integration and testing.")
add_body("Arpit Singh | Arjun Singh | Aayush Kumar")
page_break()

# 4
start_page("ABSTRACT")
add_body("Fixup is a responsive, role-based web platform for discovering and requesting household services. The system connects customers with verified service providers for categories such as electrical work, plumbing, cleaning, carpentry, air-conditioning repair and emergency services. It provides service discovery, geolocation-assisted emergency requests, provider search, booking lifecycle management, provider profiles, itemized invoices, review and rating, and separate customer and service-provider dashboards.")
add_body("The frontend is developed using HTML5, CSS3 and JavaScript. The application is served with Express, and persistent JSON storage supports authenticated API-backed workflows. The project includes a clearly labelled free demo payment flow for academic demonstration; no real money is charged in that mode.")
add_body("This report documents requirements, system design, modules, implementation, testing, limitations and future enhancements. Keywords: on-demand services, home services, Express, REST API, responsive design, emergency booking, provider dispatch.")
page_break()

# 5 declaration
start_page("DECLARATION")
add_body("We hereby declare that the project report entitled “Fixup – On-Demand Home Services Platform” submitted for the course Front End Web Development (26CA205PCB) is the record of project work carried out by us under the supervision of Mrs. Mahima Tayal.")
add_body("We further declare that this report and the project work described in it have not been submitted to any other institution for the award of any degree or diploma.")
add_body("Student 1: Arpit Singh    Signature: __________________")
add_body("Student 2: Arjun Singh    Signature: __________________")
add_body("Student 3: Aayush Kumar   Signature: __________________")
page_break()

# 6 TOC
start_page("TABLE OF CONTENTS")
add_table(["S. No.","Title","Page"],[
("1","Introduction","7"),("2","Project Description","8"),("3","Objectives","9"),("4","Requirement Analysis","11"),
("5","System Design","16"),("6","Implementation","25"),("7","Testing","35"),("8","Screenshots & Output","40"),
("9","Future Scope","38"),("10","Conclusion","45"),("Appendix A","Project Structure","45"),("Appendix B","Student Details","45")
], widths=[.6,5.1,.8])
page_break()

# 7
start_page("1. INTRODUCTION")
add_body("Finding reliable local household-service professionals remains difficult for many customers. Requests are often fragmented across calls, messaging applications and informal referrals, while providers need a structured way to receive and manage work requests.")
add_body("Fixup addresses this gap through a web platform with separate customer, provider and administrative experiences. Customers can browse categories, search nearby verified providers, create normal or emergency bookings and track status. Providers manage availability, emergency-service preference, assigned work, invoices and profile information. The project demonstrates practical frontend engineering together with authenticated backend integration.")
page_break()

# 8
start_page("2. PROJECT DESCRIPTION")
add_body("Fixup is a multi-role on-demand home-services application. The landing page presents categories and company information. Authentication provides customer and provider accounts. Customer pages support service discovery, booking, dashboards and payment review. Provider pages support pending and assigned jobs, duty status, profile management and invoice generation.")
add_body("The backend is an Express REST API with JSON persistence and role-scoped authentication. The frontend communicates with the API and also contains demo data for presentation. Live deployment is hosted on Railway. The project is an academic prototype and should not be interpreted as a production marketplace without additional security, privacy, operations and regulatory work.")
page_break()

# 9
start_page("3. OBJECTIVES")
add_bullets([
"Provide a simple and consistent customer interface for household-service discovery and booking.",
"Support customer and service-provider registration and role-specific login.",
"Enable category-based provider discovery and emergency-priority dispatch.",
"Implement normal and emergency booking workflows with clear status tracking.",
"Provide provider dashboards for pending, assigned and in-progress jobs.",
"Generate itemized invoices and a clearly labelled, free demonstration payment workflow.",
"Provide ratings and feedback after completed jobs.",
"Use responsive layouts for desktops, tablets and mobile devices.",
"Implement authenticated Express APIs for cross-device data sharing.",
"Separate normal development/demo behaviour from production payment and identity assumptions."
])
page_break()

#10
start_page("3.1 SCOPE OF THE PROJECT")
add_body("The project includes customer and provider portals, an enterprise administration portal, responsive pages, role-aware navigation, account authentication, demo accounts, provider search and distance-related functions, emergency dispatch, booking status updates, invoices, simulated checkout, reviews and persistent data.")
add_body("The following are outside the current production scope: real payment settlement, production identity verification, a real-time notification infrastructure, production-scale database operations, insurance underwriting, real electronic signatures, KYC document verification and formal customer-support operations.")
page_break()

#11
start_page("4. REQUIREMENT ANALYSIS")
add_body("Hardware requirements include a desktop or laptop with at least 4 GB RAM, keyboard or touch input and a modern display. A stable internet connection is recommended for the live deployment and map tiles.")
add_body("Software requirements include a modern browser, a code editor, Node.js and npm, Express, HTML5, CSS3 and JavaScript. Optional tools include Git and a deployment platform. The system should support Chrome, Edge or Firefox and responsive viewport widths.")
add_body("The use of browser geolocation for emergency or nearby-provider features depends on browser permission and HTTPS or a permitted local development origin.")
page_break()

#12
start_page("4.1 FEASIBILITY STUDY")
add_table(["Area","Assessment"],[
("Technical","HTML, CSS, JavaScript, Express and JSON persistence are suitable for an academic prototype."),
("Operational","Separate role workflows and demo accounts permit practical demonstration."),
("Economic","Open-source and commonly available tools can be used without paid framework licensing."),
("Schedule","Modules can be developed and tested in parallel."),
("Legal / ethical","Demo identities and payment behaviour must be clearly labelled; production use requires privacy and compliance review.")
], widths=[1.4,5.1])
page_break()

#13
start_page("4.2 FUNCTIONAL REQUIREMENTS")
add_bullets([
"Customer and provider users shall be able to register and sign in according to role.",
"Customers shall be able to browse service categories and select a requested service.",
"Customers shall be able to create normal and emergency bookings.",
"Emergency requests shall collect a main category and location.",
"Providers shall be able to view pending and assigned requests.",
"Providers shall be able to update allowed job stages and complete services through invoice generation.",
"Customers shall be able to review invoices and use the labelled demo payment flow.",
"Users shall be able to submit and view reviews subject to booking rules.",
"Administrators shall be able to review operational information in a separate portal."
])
page_break()

#14
start_page("4.3 NON-FUNCTIONAL REQUIREMENTS")
add_bullets([
"Usability: navigation and forms should be understandable with minimal training.",
"Responsiveness: layouts should adapt to desktop, tablet and mobile widths.",
"Reliability: invoice and payment state should match the final booking amount.",
"Security: role-scoped server routes should prevent unauthorized actions.",
"Maintainability: code should be organized into routes, controllers, services and frontend modules.",
"Transparency: demo accounts and demo payment must be visibly identified.",
"Availability: the application should deploy with a health-check endpoint.",
"Performance: pages and API calls should avoid unnecessary work."
])
page_break()

#15
start_page("4.4 TOOLS AND TECHNOLOGIES")
add_table(["Technology","Purpose"],[
("HTML5","Semantic page structure"),
("CSS3","Layout, theming and responsive presentation"),
("JavaScript","Browser behaviour and API integration"),
("Node.js / npm","Backend runtime and package management"),
("Express","REST API and static frontend serving"),
("JSON persistence","Demonstration and small-deployment data storage"),
("Railway","Live application deployment"),
("Git / GitHub","Version control and source repository"),
("OpenStreetMap / Leaflet","Location and map support"),
("Font Awesome","Interface icons")
], widths=[1.8,4.8])
page_break()

#16
start_page("5. SYSTEM DESIGN")
add_body("Fixup follows a layered architecture. Presentation components are implemented as HTML pages with shared CSS and JavaScript. Browser modules call a common API client. Express routes authenticate requests and forward operations to controllers. Controllers validate inputs and use the data layer to read or update JSON records.")
add_body("The design separates customer, provider and administrator roles. Sensitive operations such as invoice completion and payment confirmation are intended to be server-controlled. The frontend should not be the authority for final totals or payment status.")
page_break()

#17
start_page("5.1 SYSTEM ARCHITECTURE")
add_body("The Presentation Layer contains customer, provider and administrator pages. The Interaction Layer performs form handling and browser state management. The API and Controller Layer validates role, booking ownership and state transitions. The Persistent Data Layer stores users, providers, bookings, reviews and payment intents.")
add_body("External components may include maps, SMTP-based email in configured environments and the demo payment module. In the current free demonstration, the payment module is simulated and explicitly non-payable.")
page_break()

#18
start_page("Figure 5.1: System Architecture")
add_image(os.path.join(ASSET,"architecture.png"), width=6.2, caption="Figure 5.1: High-level Fixup architecture.")
page_break()

#19
start_page("5.2 ENTITY RELATIONSHIP DESIGN")
add_body("The conceptual data model includes CUSTOMER, PROVIDER, SERVICE, BOOKING, REVIEW and INVOICE/PAYMENT concepts. A customer creates one or more bookings. A provider may be assigned to one or more bookings. A booking belongs to a service category and may have an invoice and review.")
add_body("Provider candidates and emergency alert identifiers are maintained with booking dispatch data. Customer and provider ownership is enforced through authenticated user identifiers rather than browser-only checks.")
page_break()

#20
start_page("Figure 5.2: Entity Relationship Diagram")
add_image(os.path.join(ASSET,"er_diagram.png"), width=6.2, caption="Figure 5.2: Conceptual ER diagram.")
page_break()

#21
start_page("5.3 DFD LEVEL 0")
add_body("At Level 0, customers and providers interact with the Fixup system. Customers send registration, login, search and booking information and receive confirmations and status updates. Providers send availability, acceptance, progress and invoice information and receive assigned work.")
add_image(os.path.join(ASSET,"dfd0.png"), width=6.2, caption="Figure 5.3: DFD Level 0.")
page_break()

#22
start_page("5.4 DFD LEVEL 1")
add_body("Level 1 decomposes the system into authentication, search and booking, emergency dispatch, job lifecycle, invoice/demo payment and review processes. Data stores include user, provider, booking, application/request and review records.")
add_image(os.path.join(ASSET,"dfd1.png"), width=6.2, caption="Figure 5.4: DFD Level 1.")
page_break()

#23
start_page("5.5 SCHEMA DESIGN")
add_table(["Entity","Important fields","Purpose"],[
("Customer","id, name, phone, address, username","Customer account"),
("Provider","id, name, category, city, status, KYC","Provider profile and availability"),
("Booking","id, customerId, providerId, category, status","Service request and lifecycle"),
("Invoice","items, quotedAmount, totalAmount","Itemized final bill"),
("Payment intent","id, bookingId, amount, status","Demo or gateway payment reference"),
("Review","bookingId, customerId, providerId, rating","Post-service feedback")
], widths=[1.1,3.2,2.3])
page_break()

#24
start_page("5.6 WEBSITE ARCHITECTURE")
add_body("The frontend uses shared CSS themes and role-aware navigation. Major areas include public pages, customer pages, provider pages and administrator pages. Public pages include home, services and emergency request. Customer pages include dashboard, bookings and profile. Provider pages include dashboard, pending jobs, assigned jobs and earnings.")
add_body("Shared JavaScript modules manage storage, API requests and page initialization. Server routes are grouped under services, providers, bookings, administrators, authentication and payments.")
add_image(os.path.join(ASSET,"use_case.png"), width=5.9, caption="Figure 5.5: Use case diagram.")
page_break()

#25
start_page("6. MODULE DESCRIPTION - CUSTOMER")
add_body("The customer module provides registration and login, service discovery, booking creation and dashboard tracking. It displays active, completed and cancelled booking states and allows post-service rebooking or payment actions.")
add_body("For emergency requests, the customer selects a main category and uses browser location or a draggable map pin. The confirmation step presents a clear success state and booking identifier.")
page_break()

#26
start_page("6.1 MODULE DESCRIPTION - PROVIDER")
add_body("The provider module supports duty status, profile information, emergency-service preference, pending requests and assigned work. Providers can accept or decline requests and update allowed stages.")
add_body("After work is in progress, the provider generates an itemized invoice. The provider can add agreed material or tool costs. The final amount is locked for customer review and payment.")
page_break()

#27
start_page("6.2 MODULE DESCRIPTION - ADMINISTRATION")
add_body("The administration portal is a separate role with operational dashboards, provider KYC review, customer and booking views and dispatch control. Administrative account defaults in the repository are demonstration credentials and should be replaced before real deployment.")
add_body("New-provider behavior in the user interface should avoid presenting earnings or performance trends until there is an actual completed and paid job.")
page_break()

#28
start_page("6.3 EMERGENCY REQUEST MODULE")
add_body("The emergency module prioritizes a short, simple flow. The customer selects a primary category, obtains a detected location and confirms the priority request. No detailed free-text description is required.")
add_body("The backend dispatch logic may target only matching providers who opted in to emergency availability and are online and verified. The interface should communicate request status and booking identifier clearly.")
page_break()

#29
start_page("6.4 BOOKING AND STATUS MODULE")
add_body("Booking statuses represent the lifecycle from pending or assigned through accepted, in progress and completed or cancelled. Server-side transitions should prevent skipping steps or unauthorized updates.")
add_body("Customers and providers receive role-filtered booking records. Assigned-provider contact details are not exposed to every candidate provider.")
page_break()

#30
start_page("6.5 INVOICE AND DEMO PAYMENT")
add_body("After the provider marks the service ready for completion, the invoice module combines the quoted service charge with provider-entered additional items. Amounts are validated and the final total is locked.")
add_body("The free demo payment flow creates a non-payable visual QR reference and a confirm-payment button for demonstration. It does not contact a bank or payment service and no real money moves.")
page_break()

#31
start_page("7. IMPLEMENTATION DETAILS - FRONTEND")
add_body("The frontend uses HTML for structure, CSS for layout and themes, and JavaScript for interactions. Shared scripts initialize navigation, authentication state and toasts. Page-specific scripts render dashboards, booking forms, maps and provider controls.")
add_body("Responsive breakpoints and accessible labels help the application work across screen sizes. Browser state is used for presentation, but server APIs remain authoritative for shared and role-sensitive operations.")
page_break()

#32
start_page("7.1 FRONTEND PAGE AND COMPONENT ORGANIZATION")
add_body("The public frontend is organized as a collection of HTML documents under frontend/pages and other role-specific directories. index.html acts as the public entry point. Public navigation leads to service listings, how-it-works information, emergency requests, reviews and contact pages. Login and registration pages are shared by customer and provider flows but branch according to role.")
add_body("The customer area contains dashboard, booking history, profile and settings pages. The provider area contains dashboard, pending jobs, assigned jobs, earnings, service history and profile pages. The administrative area is isolated in frontend/admin with its own login and operational pages. Relative paths are used extensively so that the frontend can be served both locally and from a subpath on Railway.")
add_body("Shared CSS is divided according to responsibility. themes.css defines light and dark mode variables, global.css provides reset and common utility styles, and navbar.css controls role-aware navigation. home.css, customer.css, provider.css and auth.css provide page or role-specific styling. This separation reduces duplication, although the project may benefit from further extraction of repeated components in a future framework-based implementation.")
add_body("Shared JavaScript modules include store.js for browser state, api.js for authenticated requests, theme.js for appearance and app.js for navigation, footer/navbar mounting and notifications. Page-specific modules such as customer.js, provider.js, booking.js and auth.js initialize the relevant document. Scripts are loaded as classic browser scripts rather than compiled modules in every page, which keeps deployment simple but requires attention to load order and global name availability.")
page_break()

#33
start_page("7.2 FRONTEND STATE AND DATA FLOW")
add_body("FixupStore is a browser-side store that seeds demo customers, providers, services and bookings and persists its data locally. It provides methods for retrieving users and bookings, updating statuses, merging remote API results and recording local demo actions. Local state is useful for demonstrations and immediate interface feedback, particularly when the API is unavailable.")
add_body("A browser session stores the active role and user identifier. Role-aware navigation and page guards use this session to prevent customers and providers from seeing pages intended for another role. These frontend checks improve usability but are not a security boundary. Server authentication and role authorization remain necessary for protected operations.")
add_body("The API client attaches the stored bearer token to authenticated requests. It parses JSON responses and converts unsuccessful HTTP responses into JavaScript errors containing status and message fields. The booking synchronization function refreshes shared records at intervals and when the page becomes visible. Provider refreshes can request dashboard and review data while customer refreshes retrieve bookings.")
add_body("Merge operations combine remote records into browser state while preserving fields that may be needed for presentation. Invalid or incomplete remote entries should be ignored to prevent a malformed API response from corrupting the local store. The frontend also listens for cross-tab or store-update events so that open dashboards can rerender after a state change.")
page_break()

#34
start_page("7.3 USER INTERFACE, FORMS AND VALIDATION")
add_body("Forms are used for login, customer and provider registration, service booking, provider profile changes, invoice items and reviews. HTML form controls provide labels and basic constraints, while JavaScript performs additional checks such as required values, password length, numeric amounts and role-specific fields.")
add_body("Provider registration is a multi-step process. Personal details are collected before address, skills, KYC and review steps. The interface uses a progress indicator and step navigation to reduce cognitive load. Sensitive KYC values should be handled according to real privacy and document-security requirements before production use.")
add_body("Booking forms allow a customer to choose service details and location. Emergency booking emphasizes a primary category, current location and confirmation rather than a long description. Normal booking may include date, time and service-specific details. UI feedback uses badges, alerts and toast notifications.")
add_body("Invoice forms constrain additional items to descriptions and positive validated amounts. The browser should not decide that a payment is final. The backend checks booking ownership, completion status and exact invoice totals before payment or earnings state is recorded.")
page_break()

#35
start_page("7.4 RESPONSIVENESS, THEMES AND ACCESSIBILITY")
add_body("The CSS theme variables define light and dark colors for surfaces, text, borders and semantic success, warning and danger states. theme.js updates the document theme and persisted preference. Navigation and cards use flexible layouts and media queries to adapt to smaller viewports.")
add_body("A responsive report should distinguish horizontal scaling from usable responsive behavior. Critical controls should remain visible, tables should be readable, and mobile screens should avoid fixed-width layouts that require horizontal scrolling. Full-page screenshots in this report illustrate desktop behavior; actual mobile testing should include login, booking, emergency and dashboards.")
add_body("Accessibility considerations include labels associated with inputs, keyboard-operable controls, visible focus states, meaningful alternative text for images and use of semantic sections. Toasts and status messages should be announced appropriately where assistive technology is used.")
add_body("This academic implementation can be improved with automated accessibility scans, a keyboard-only test pass, reduced-motion handling, sufficient contrast and standardized icon labels. Some Font Awesome icons are decorative and should not be announced where adjacent text already explains the action.")
page_break()

#36
start_page("7.5 BACKEND REQUEST AND ROUTING MODEL")
add_body("The Express server loads environment values, creates the application and mounts routers at /api/services, /api/providers, /api/bookings, /api/admin, /api/auth and /api/payments. CORS is enabled, JSON request parsing is configured and static frontend directories are served. A /api/health route reports service status.")
add_body("Routes should remain thin. Route modules associate HTTP methods and URL patterns with middleware and controller functions. Authentication middleware verifies a bearer token and attaches an authenticated user to the request. requireRole middleware ensures that customer-only or provider-only operations cannot be invoked by another role.")
add_body("A request may pass through authentication, role authorization and controller validation before reaching the database. The controller returns explicit HTTP statuses and a consistent success/error JSON shape. Request logging includes method and URL, which helps debugging but can be replaced or extended with structured logs in production.")
add_body("Static middleware serves frontend resources and the Express server can serve the root application. Railway deployment uses an application start command and health check; a persistent volume can be mounted when JSON-backed data must survive restarts.")
page_break()

#37
start_page("7.6 AUTHENTICATION, SESSION TOKENS AND PASSWORDS")
add_body("Authentication begins by comparing an identifier and password against a customer or provider account. The repository includes password-hashing support and session-token middleware. Session payload information includes user identifier, username, role and expiration.")
add_body("The token is signed using a server session secret. Verification recalculates the signature and validates expiration and role. This approach is suitable for an academic prototype, but production deployment requires careful secret rotation, secure cookie or token storage policy, revocation strategy and more complete account security.")
add_body("Demo accounts have known credentials and should never be treated as proof of production authentication quality. The report should clearly state that these accounts are test identities. For real users, email verification, password reset, account lockout policy and monitoring should be reviewed.")
add_body("OTP verification is implemented for registration workflows. Email delivery depends on SMTP configuration. If SMTP is unavailable in development, the application may log or expose a demo code for testing, but production mode should fail securely instead of pretending an email was sent.")
page_break()

#38
start_page("7.7 DATABASE AND PERSISTENCE DESIGN")
add_body("The database module is a JavaScript JSON-backed store. It initializes from a persistent data file or seed data, normalizes expected collections and saves changed state back to disk. Collections include services, customers, providers, bookings, reviews and payment intents.")
add_body("JSON persistence provides simple deployment and makes the academic project easy to inspect. It is not a substitute for a relational or document database in a concurrent production system. File writes can be lost or conflict if several instances of the application run against the same non-shared volume.")
add_body("Railway should use a persistent data directory mounted to the filesystem when JSON storage is intended to survive restarts. The repository still needs backup and migration procedures. A future database could use PostgreSQL for relational consistency and add migrations and constraints.")
add_body("Seed and migration logic may update provider identifiers or add default fields to older records. Such logic must be reviewed carefully because it can overwrite or mutate existing user data. Every migration should be idempotent and preserve a backup.")
page_break()

#39
start_page("7.8 CORE BACKEND MODULES")
add_body("The booking controller creates requests, filters role-visible records, changes allowed statuses, assigns or declines providers, cancels eligible bookings and submits reviews. Booking creation validates required fields and uses location and provider search for normal or emergency matching.")
add_body("The provider controller returns providers, search results, provider dashboard and reviews, and allows duty/emergency updates. Sensitive provider dashboard routes are authenticated and provider-role restricted.")
add_body("The payment controller provides legacy mock Razorpay-shaped routes and the free demo QR routes. Demo checkout creates or reuses a request, verifies booking ownership and invoice amount, and records payment only after customer confirmation.")
add_body("The admin controller provides metrics and KYC status changes. Administrative authorization is separate from customer/provider role middleware and relies on an administrator key or session mechanism. Default demo administrator credentials must not be used for real operation.")
page_break()

#40
start_page("7.9 EMERGENCY DISPATCH AND DISTANCE LOGIC")
add_body("Emergency dispatch is designed to be category-specific and restricted to emergency opt-in providers. Matching should consider category, online status, verification status and distance or service area. The application should not broadcast to every provider.")
add_body("Provider search can calculate distance using coordinates and select providers within a configured radius. Emergency requests contain location coordinates and may retain no long description in the simple flow.")
add_body("A booking stores candidate providers or emergency alert identifiers. Pending requests remain available to eligible providers; assignment changes booking state and provider ownership. Declined providers should be excluded from later assignment attempts.")
add_body("Location permissions can fail or be unavailable. The UI should present a clear error and avoid creating an emergency booking without coordinates. Geolocation is sensitive and should be collected only for the stated service purpose.")
page_break()

#41
start_page("7.10 INVOICE, DEMO PAYMENT AND PROVIDER EARNINGS")
add_body("The provider completion flow expects the provider to enter additional items only after the job is in progress. The base quoted amount and additional items are combined into an itemized invoice. Amounts should be positive and represented safely to avoid decimal rounding problems.")
add_body("The backend is the authority for completion and invoice state. It must prevent direct status completion without an invoice and prevent unauthorized providers from editing or completing another provider's booking.")
add_body("The demo payment flow uses a non-payable visual graphic and an explicit confirm-simulation action. If the booking amount is changed or the intent no longer matches, confirmation is rejected. Successful demo confirmation records payment and may update provider earnings.")
add_body("For a real gateway, the same flow should create an order on the backend, never on the public browser, and mark payment only after verified gateway status or signed webhook. Earnings must be credited only after verified settlement or approved internal status.")
page_break()

#42
start_page("7.11 RATINGS, FEEDBACK AND PROVIDER RANKING")
add_body("A review is accepted only for an eligible completed booking and only by the customer who placed it. Duplicate reviews should be rejected. Provider rating and review count can be recalculated or incrementally updated after a successful review.")
add_body("New providers should not show fabricated reviews or performance trends. They should display zero jobs or ratings until real activity exists. The interface should avoid earnings and trend panels for a new provider where no completed paid jobs exist.")
add_body("Ranking or selection of providers can consider distance, availability, verification and emergency opt-in. Production ranking should document whether ratings, response time and completed jobs affect order. Provider incentives should be transparent and not manipulate emergency dispatch unfairly.")
page_break()

#43
start_page("7.12 ADMINISTRATION AND OPERATIONS")
add_body("The admin portal provides service metrics and provider review controls. Metrics may include active bookings, GMV or platform calculations, provider count and pending KYC. The sample interface should clearly distinguish demonstration metrics from authoritative accounting.")
add_body("Operational logging should record significant events such as booking creation, assignment, decline, cancellation, completion, invoice finalization and payment. Audit records should have controlled access and retention.")
add_body("Deployment operations include health checks, environment-variable review, persistent storage, restart behavior and backup. A production system should monitor API latency and errors, payment failures, dispatch delays and database health.")
page_break()

#32
start_page("7.1 IMPLEMENTATION DETAILS - BACKEND")
add_body("Express mounts service, provider, booking, administrator, authentication and payment routers. Middleware verifies a signed session token and enforces customer or provider roles.")
add_body("Controllers validate ownership and state transitions. The JSON database persists records and demo seed data. For a production deployment, a relational or document database and stronger identity and secret management should replace demonstration storage.")
page_break()

#33
start_page("7.2 SECURITY AND VALIDATION")
add_body("Security measures include role-scoped API routes, ownership checks, amount validation and server-side control of completed invoices and payment state. Demo passwords and session configuration must not be reused in production.")
add_body("Known prototype limitations include demo credentials, JSON persistence, and a payment simulation. Real production use requires HTTPS, secret management, password policy review, input sanitization, rate limiting, audit logging and privacy controls.")
page_break()

#34
start_page("7.3 RUNNING AND DEPLOYMENT")
add_body("The application can be installed with npm and started with the project scripts. Railway configuration includes the application start command, health check and persistent data directory when appropriate.")
add_body("Live deployment should set `NODE_ENV`, a strong stable `SESSION_SECRET`, public application URL and a persistent volume where JSON-backed data is required. Demo credentials are for testing only.")
page_break()

#35
start_page("8. TESTING")
add_body("Testing should cover login, role restrictions, normal booking, emergency booking, provider acceptance, status transitions, invoice validation, review submission and demo payment. Automated tests should verify server behavior and browser store behavior.")
add_body("The repository includes Node test suites for API and frontend store behavior. Test execution should be recorded after code changes and against the deployed environment.")
page_break()

#36
start_page("8.1 TEST CASES")
add_table(["Test ID","Scenario","Expected result"],[
("TC-01","Open landing page","Page and navigation load."),
("TC-02","Customer/provider login","Role-specific dashboard opens."),
("TC-03","Unauthorized route access","Forbidden or unauthorized response."),
("TC-04","Create normal booking","Booking is persisted and visible."),
("TC-05","Create emergency booking","Priority request targets eligible providers."),
("TC-06","Skip completion without invoice","Request is rejected."),
("TC-07","Create final invoice","Quoted and additional items produce final total."),
("TC-08","Confirm mismatched demo payment","Payment is rejected."),
("TC-09","Submit duplicate review","Request is rejected."),
("TC-10","Mobile layout","Content adapts without desktop-only layout.")
], widths=[.7,2.5,3.4])
page_break()

#37
start_page("8.2 TESTING AND RESULT RECORD")
add_body("The expected test result is a pass only when the server response, persisted state and visible interface agree. A demo that visibly changes UI without updating server state should be considered incomplete.")
add_body("At report preparation, the project may be evaluated using live deployment and local tests. Detailed recorded pass/fail counts and dates should be inserted from the final test run to keep the report accurate.")
add_body("Recommended result presentation:")
add_table(["Area","Observation"],[
("API tests","Expected to cover authentication, dispatch, invoice and payment behavior."),
("Frontend store tests","Expected to cover local merge and invoice/payment behavior."),
("Manual browser tests","Expected to cover navigation and responsive layouts."),
("Live deployment","Expected to verify public URLs and API health.")
], widths=[2,4.6])
page_break()

#38
start_page("9. LIMITATIONS AND FUTURE ENHANCEMENTS")
add_body("The JSON store is suitable for an academic or small demonstration deployment but not for high-concurrency production use. Demo payment is intentionally not a real payment gateway. Browser-only state can differ from server state. Email, KYC, identity verification and production notification workflows require additional operational components.")
add_body("Future work should include a production database, secure authentication, HTTPS, password hashing policy review, real payment integration, cloud notification services, audit logs, rate limiting, production KYC verification and a monitoring and backup strategy.")
page_break()

#39
start_page("9.1 FUTURE SCOPE")
add_body("Future releases could include real-time provider tracking, push notifications, chat, multilingual support, advanced provider ranking, service warranties, subscription plans, background-verified provider badges and richer customer support.")
add_body("Payments should move to an authorized provider and be confirmed only through server-side status checks and signed webhooks. Earnings should be credited only after a verified payment or approved off-platform settlement policy.")
page_break()

#40
start_page("Figure 8.1: Login Screenshot")
add_image(os.path.join(ASSET,"login.png"), width=6.2, caption="Figure 8.1: Working login page from the live deployment.")
page_break()

#41
start_page("Figure 8.2: Landing Page Screenshot")
add_image(os.path.join(ASSET,"home.png"), width=6.2, caption="Figure 8.2: Working landing page from the live deployment.")
page_break()

#42
start_page("Figure 8.3: Services and Emergency Screens")
add_image(os.path.join(ASSET,"services.png"), width=5.9, caption="Figure 8.3(a): Services and pricing page.")
page_break()

#43
start_page("Figure 8.4: Customer Dashboard")
add_image(os.path.join(ASSET,"customer-dashboard.png"), width=6.2, caption="Figure 8.4: Customer dashboard after demonstration login.")
page_break()

#44
start_page("Figure 8.5: Provider Dashboard")
add_image(os.path.join(ASSET,"provider-dashboard.png"), width=6.2, caption="Figure 8.5: Provider dashboard from the live deployment.")
page_break()

#45
start_page("10. CONCLUSION, REFERENCES AND APPENDICES")
add_body("Conclusion: Fixup demonstrates an end-to-end academic home-services platform with role-specific interfaces, booking workflows, provider dispatch, invoice handling, reviews and a clearly labelled demo payment mode.")
add_body("References: MDN Web Docs — HTML, CSS and JavaScript; Node.js Documentation; Express Documentation; Railway Documentation; OpenStreetMap/Leaflet documentation; repository README and source code.")
add_body("Appendix A – Project Structure: index.html, frontend, backend, routes, controllers, services, tests and configuration files.")
add_body("Appendix B – Student Details:")
add_table(["Field","Details"],[
("Student names","Arpit Singh, Arjun Singh, Aayush Kumar"),
("Course","Front End Web Development (26CA205PCB)"),
("Supervisor","Mrs. Mahima Tayal"),
("Academic session","2026-27"),
("Live URL","https://fixup-home-services-production.up.railway.app/")
], widths=[1.7,4.9])

doc.save(OUT)
print(OUT)
print("pages markers:", page_count)
