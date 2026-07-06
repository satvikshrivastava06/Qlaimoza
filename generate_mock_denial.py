import os
from PIL import Image, ImageDraw, ImageFont

def generate_denial_image(output_path="carefirst_denial.png"):
    # Create a white canvas (A4 ratio approx, e.g. 800 x 1000)
    img = Image.new('RGB', (800, 1000), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    
    # We choose standard default sans font since custom fonts may not be available on windows path
    try:
        font_title = ImageFont.truetype("arial.ttf", 24)
        font_header = ImageFont.truetype("arial.ttf", 16)
        font_body = ImageFont.truetype("arial.ttf", 12)
        font_small = ImageFont.truetype("arial.ttf", 9)
    except IOError:
        font_title = ImageFont.load_default()
        font_header = ImageFont.load_default()
        font_body = ImageFont.load_default()
        font_small = ImageFont.load_default()
        
    # Draw a simulated corporate letterhead banner
    draw.rectangle([0, 0, 800, 15], fill=(24, 43, 73))
    
    # CareFirst Header
    draw.text((40, 40), "CareFirst BlueCross BlueShield", fill=(24, 43, 73), font=font_title)
    draw.text((40, 70), "Clinical Review Department | 10455 Mill Run Circle, Owings Mills, MD 21117", fill=(80, 80, 80), font=font_small)
    draw.line([40, 85, 760, 85], fill=(200, 200, 200), width=1)
    
    # Notice details
    draw.text((40, 105), "Date of Notice: June 20, 2026", fill=(50, 50, 50), font=font_header)
    draw.text((40, 125), "Patient Name: Alex Smith", fill=(50, 50, 50), font=font_body)
    draw.text((40, 140), "Date of Birth: 04/18/1985", fill=(50, 50, 50), font=font_body)
    draw.text((40, 155), "Member/Policy ID: CF-992211A", fill=(50, 50, 50), font=font_body)
    draw.text((40, 170), "Claim Reference Number: CF-CLM-2026-8809", fill=(50, 50, 50), font=font_body)
    
    # Title
    draw.text((40, 210), "NOTICE OF ADVERSE DETERMINATION — CLAIM DENIED", fill=(200, 40, 40), font=font_header)
    
    # Body text
    body_lines = [
        "Dear Alex Smith,",
        "",
        "We are writing to notify you that CareFirst has reviewed the request submitted by your provider",
        "for a Brain MRI (billed under CPT code 70553) to address your diagnosis of Low Back Pain (ICD-10 M54.5).",
        "",
        "Based on our clinical review of the evidence submitted, we have determined that this service does not",
        "meet the medical necessity guidelines under CareFirst Corporate Policy POL-MRI-001.",
        "Under POL-MRI-001, coverage for advanced neuroimaging scans (such as MRI) for back/spine issues is",
        "approved only after a documented 6-week trial of conservative therapy, including physical therapy",
        "visits or chiropractic care, has been completed and has failed to show improvement.",
        "",
        "Because our claims logs do not show any documented history of first-line physical therapy or conservative",
        "therapy trials for this episode, the requested Brain MRI (CPT 70553) is hereby denied.",
        "",
        "How to Appeal: You have the right to file a formal appeal within 180 days of this notice. If you wish to appeal,",
        "please submit a written letter explaining why you disagree, along with any medical records detailing your",
        "previous conservative therapies, to the Appeals and Grievance Department, P.O. Box 14115, Owings Mills, MD.",
        "",
        "Sincerely,",
        "Clinical Appeals and Review Committee",
        "CareFirst BlueCross BlueShield"
    ]
    
    y = 240
    for line in body_lines:
        draw.text((40, y), line, fill=(50, 50, 50), font=font_body)
        y += 18
        
    # Draw some tiny text at the bottom to trigger "dark pattern" recognition
    draw.text((40, 950), "*Disclaimer: This letter serves as administrative documentation. Notice limitations apply. Appeal forms are not provided directly with notice guidelines.", fill=(150, 150, 150), font=font_small)

    img.save(output_path)
    print(f"Mock denial letter image successfully created at: {output_path}")

if __name__ == '__main__':
    generate_denial_image()
