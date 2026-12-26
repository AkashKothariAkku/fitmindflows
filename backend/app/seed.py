"""Idempotent seed: `python -m app.seed` (add `--force` to overwrite existing seeded rows)."""
import asyncio
import logging
import sys
from datetime import UTC, datetime, time, timedelta

from sqlalchemy import select

from app.core.config import settings
from app.core.permissions import ROLE_DEFS
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import (
    Amenity, BlogCategory, BlogPost, Branch, ClassTemplate, Coupon, Faq, GalleryItem, JobPosting, Offer, Page, Plan,
    Program, Role, SeoRedirect, Setting, Testimonial, Trainer, User,
)
from app.models.gym import branch_amenities, program_branches, trainer_branches
from app.seed_blog import POSTS
from app.services.referrals import ensure_referral_code
from app.services.schedule import generate_sessions

log = logging.getLogger("seed")
FORCE = "--force" in sys.argv
NO_DEMO = "--no-demo" in sys.argv  # skip the demo staff/member logins (non-production only creates them anyway)


def img(pid: str, w: int = 1400) -> str:
    return f"https://images.unsplash.com/{pid}?auto=format&fit=crop&w={w}&q=80"


async def upsert(db, model, key: str, values: dict, force: bool = False):
    obj = (await db.execute(select(model).where(getattr(model, key) == values[key]))).scalars().first()
    if obj is None:
        obj = model(**values)
        db.add(obj)
        await db.flush()
    elif force or FORCE:
        for k, v in values.items():
            setattr(obj, k, v)
        await db.flush()
    return obj


def seo(title: str, desc: str, og: str | None = None, **kw) -> dict:
    return {"title": title[:60], "description": desc[:160], "canonical": None, "og_image": og, "noindex": False,
            "keywords": kw.get("keywords", []), "schema_override": None}


# ------------------------------------------------------------------ data
AMENITIES = [
    ("Air-conditioned floor", "snowflake", "Fully air-conditioned training floor, comfortable through the Jaipur summer."),
    ("Free weights & power racks", "dumbbell", "Dumbbells up to 60 kg, Olympic bars, plates and power racks."),
    ("Cardio zone", "activity", "Treadmills, cross-trainers, spin bikes and rowers."),
    ("Functional training area", "zap", "Turf, sleds, battle ropes, kettlebells and TRX."),
    ("Group class studio", "users", "Dedicated mirrored studio for HIIT, yoga, zumba and pilates."),
    ("Personal training zone", "target", "Private area for one-on-one coaching sessions."),
    ("Steam & shower rooms", "droplets", "Clean showers and steam facility after your workout."),
    ("Lockers", "lock", "Secure lockers for your belongings."),
    ("Nutrition counter", "apple", "Protein shakes, healthy snacks and a nutrition desk."),
    ("Ample parking", "car", "Two-wheeler and four-wheeler parking for members."),
    ("CCTV & first aid", "shield-check", "24x7 CCTV and trained first-aid staff on every shift."),
    ("Free Wi-Fi", "wifi", "Fast Wi-Fi for members and visitors."),
]

HOURS = {d: [{"open": "05:30", "close": "22:30"}] for d in ("mon", "tue", "wed", "thu", "fri", "sat")}
HOURS["sun"] = [{"open": "07:00", "close": "13:00"}]

BRANCHES = [
    {
        "slug": "jaisinghpura-khor", "name": "FitMindFlows Jaisinghpura Khor (HQ)", "city": "Jaipur", "state": "Rajasthan", "pincode": "302031",
        "address": "261, Shree Shiv Nagar, Nayla Road, Jaisinghpura Khor, Jaipur, Rajasthan 302031", "lat": 26.8033, "lng": 75.8563,
        "phone": "+918696610310", "whatsapp": "+918696610310", "email": "fitmindflows@gmail.com", "rating": 4.9, "review_count": 212,
        "hero": "photo-1534438327276-14e5300c3a48",
        "description": "Our flagship studio on Nayla Road combines a full strength floor, a group class studio and a dedicated personal training zone. Coaches here design programmes for fat loss, muscle gain, stress relief and corporate wellness.",
        "gallery": ["photo-1534438327276-14e5300c3a48", "photo-1571019613454-1cb2f99b2d8b", "photo-1540497077202-7c8a3999166f"],
        "seo": ("Gym in Jaisinghpura Khor, Jaipur | FitMindFlows HQ", "Train at FitMindFlows HQ on Nayla Road, Jaisinghpura Khor: strength floor, group classes, personal training and nutrition coaching. Book a free trial."),
    },
    {
        "slug": "vaishali-nagar", "name": "FitMindFlows Vaishali Nagar (Sample Branch)", "city": "Jaipur", "state": "Rajasthan", "pincode": "302021",
        "address": "Sample address - 2nd Floor, Central Spine, Vaishali Nagar, Jaipur, Rajasthan 302021 (replace in Admin)", "lat": 26.9124, "lng": 75.7444,
        "phone": "+918696610310", "whatsapp": "+918696610310", "email": "fitmindflows@gmail.com", "rating": 4.8, "review_count": 134,
        "hero": "photo-1571902943202-507ec2618e8f",
        "description": "Sample branch listing for Vaishali Nagar: a bright, modern floor with cardio zone, functional area and a yoga and mobility studio. Update the address, timings and photos from the admin panel.",
        "gallery": ["photo-1571902943202-507ec2618e8f", "photo-1517836357463-d25dfeac3438", "photo-1526506118085-60ce8714f8c5"],
        "seo": ("Gym in Vaishali Nagar, Jaipur | FitMindFlows", "Modern gym in Vaishali Nagar, Jaipur with cardio, strength, HIIT, yoga and personal training. Sample branch page - book a free trial pass."),
    },
    {
        "slug": "malviya-nagar", "name": "FitMindFlows Malviya Nagar (Sample Branch)", "city": "Jaipur", "state": "Rajasthan", "pincode": "302017",
        "address": "Sample address - Ground Floor, Sector 4, Malviya Nagar, Jaipur, Rajasthan 302017 (replace in Admin)", "lat": 26.8558, "lng": 75.8117,
        "phone": "+918696610310", "whatsapp": "+918696610310", "email": "fitmindflows@gmail.com", "rating": 4.7, "review_count": 96,
        "hero": "photo-1517836357463-d25dfeac3438",
        "description": "Sample branch listing for Malviya Nagar: strength-focused floor, small-group classes and a recovery corner with steam. Update every detail in the admin panel before launch.",
        "gallery": ["photo-1517836357463-d25dfeac3438", "photo-1574680096145-d05b474e2155", "photo-1605296867304-46d5465a13f1"],
        "seo": ("Gym in Malviya Nagar, Jaipur | FitMindFlows", "Strength and group training gym in Malviya Nagar, Jaipur with certified coaches, nutrition guidance and flexible plans. Sample page - book a free trial."),
    },
]

PROGRAMS = [
    ("personal-training", "Personal Training", "strength", "One coach. One plan. Your goal.", "photo-1581009146145-b5ef050c2e1e", "target", "60 min", "All levels", True,
     "Individual coaching with a complete assessment, custom programming, form correction and weekly progress reviews. Available offline at our branches and online over video.",
     ["Custom workout and nutrition plan", "Form correction on every lift", "Weekly progress check-ins", "Flexible slots, offline or online"]),
    ("strength-training", "Strength & Muscle Building", "strength", "Build real, lasting strength.", "photo-1534438327276-14e5300c3a48", "dumbbell", "60 min", "Beginner to advanced", True,
     "Structured barbell, dumbbell and machine training with progressive overload. Learn the squat, hinge, push and pull patterns and add strength every week.",
     ["Progressive overload programming", "Technique coaching", "Muscle gain and fat loss friendly", "Suitable for all experience levels"]),
    ("hiit-fat-burn", "HIIT Fat Burn", "hiit", "45 minutes. Maximum burn.", "photo-1517963879433-6ad2b056d712", "flame", "45 min", "Intermediate", True,
     "High-intensity interval circuits that mix strength and cardio. Burn calories during the class and for hours after, in a high-energy small group.",
     ["Burns up to 500+ calories a session", "Small groups of 12-20", "Scalable for every fitness level", "Music-driven, coach-led sessions"]),
    ("yoga-mobility", "Yoga & Mobility", "yoga", "Move better. Breathe deeper.", "photo-1544367567-0f2fcb009e0b", "leaf", "60 min", "All levels", True,
     "Hatha and vinyasa-based classes that improve flexibility, posture and joint health. Ideal for desk workers and as recovery from heavy training.",
     ["Improves flexibility and posture", "Reduces back and neck tension", "Beginner friendly", "Includes guided breathwork"]),
    ("zumba-dance-fitness", "Zumba & Dance Fitness", "zumba", "Dance your way to fit.", "photo-1518611012118-696072aa579a", "music", "50 min", "All levels", False,
     "Latin and Bollywood-inspired dance workouts. No dance experience needed, just bring your energy.",
     ["Fun, full-body cardio", "No experience required", "Great stress buster", "Community atmosphere"]),
    ("pilates-core", "Pilates & Core", "pilates", "Strong core, steady posture.", "photo-1506126613408-eca07ce68773", "circle-dot", "50 min", "All levels", False,
     "Mat-based pilates focusing on deep core strength, spinal alignment and control. Excellent for rehab support and posture.",
     ["Core and posture focus", "Low impact on joints", "Improves balance", "Suitable for beginners"]),
    ("mma-boxing-conditioning", "Boxing & MMA Conditioning", "mma", "Punch, kick, sweat.", "photo-1549060279-7e168fcee0c2", "swords", "60 min", "Intermediate", False,
     "Padwork, bag work and conditioning drills inspired by boxing and MMA. Great for fitness, coordination and confidence.",
     ["Full-body conditioning", "Improves coordination and stamina", "Beginner-safe technique coaching", "Stress relief"]),
    ("nutrition-coaching", "Nutrition Coaching", "nutrition", "Eat well. Keep it Indian.", "photo-1512621776951-a57141f2eefd", "apple", "Monthly", "All levels", True,
     "Personalised Indian meal plans based on your goal, preferences and medical history with weekly check-ins and habit coaching.",
     ["Personalised Indian diet plans", "Vegetarian, Jain and non-veg options", "Weekly accountability", "Grocery and eating-out guidance"]),
    ("corporate-wellness", "Corporate Wellness", "corporate", "Healthier teams. Better work.", "photo-1552674605-db6ffd4facb5", "briefcase", "Custom", "All levels", False,
     "On-site and in-studio wellness programmes for companies: desk mobility, stress workshops, fitness challenges and discounted employee memberships.",
     ["On-site or in-studio sessions", "Stress and mental-wellness workshops", "Team fitness challenges", "Custom employee membership rates"]),
    ("mind-stress-relief", "Stress Relief & Mind Programme", "mind", "Calm your body and mind.", "photo-1470116892389-0de5d9770b2c", "brain", "45 min", "All levels", True,
     "A blend of breathwork, guided mobility and light strength designed to lower stress and improve sleep and focus.",
     ["Breathwork and relaxation techniques", "Improves sleep quality", "Reduces anxiety and tension", "Gentle on the body"]),
]

PLANS = [
    ("gym-monthly", "Gym Membership - Monthly", "gym", 2499, 2999, 30, False, None, ["Unlimited gym floor access", "1 free fitness assessment", "Access to one branch", "Locker and shower access"]),
    ("gym-quarterly", "Gym Membership - Quarterly", "gym", 6499, 7497, 90, True, None, ["Unlimited gym floor access", "Free fitness assessment", "2 free personal training intro sessions", "Access to all branches", "One freeze of up to 15 days"]),
    ("gym-half-yearly", "Gym Membership - Half-Yearly", "gym", 10999, 14994, 180, False, None, ["Unlimited gym floor access", "Quarterly body composition analysis", "4 free personal training intro sessions", "Access to all branches", "Freeze up to 30 days"]),
    ("gym-annual", "Gym Membership - Annual", "gym", 17999, 29988, 365, False, None, ["Best value per month", "All-branch access", "Free nutrition consultation", "6 free personal training sessions", "Freeze up to 30 days", "Priority class booking"]),
    ("personal-training-12", "Personal Training - 12 Sessions", "pt", 9999, 12000, 45, False, 12, ["12 one-on-one sessions", "Custom workout programme", "Nutrition guidance", "Progress tracking", "Valid for 45 days"]),
    ("small-group-classes", "Small-Group Classes - Monthly", "group", 3499, 4200, 30, False, 20, ["Up to 20 group classes a month", "HIIT, yoga, zumba, pilates", "Book via app or website", "Max 20 members per class"]),
    ("online-coaching", "Online Coaching - Monthly", "online", 1999, 2500, 30, False, None, ["Weekly video check-ins", "Custom workout plan in the app", "Nutrition guidance", "Chat support from your coach"]),
    ("day-pass", "Day Pass", "day_pass", 399, 499, 1, False, None, ["Single-day gym access", "Try a group class", "No commitment"]),
    ("corporate-wellness-monthly", "Corporate Wellness - Per Employee", "corporate", 1499, 1999, 30, False, None, ["Discounted employee membership", "Monthly wellness workshop", "Onboarding fitness assessment", "Dedicated account manager"]),
]

TRAINERS = [
    ("akash-kothari", "Akash Kothari", "Founder & Head Coach", "photo-1500648767791-00dcc994a43e", 12, ["Strength", "Fat loss", "Mind-body coaching"], ["ACE Certified Personal Trainer", "Precision Nutrition L1"], 5.0,
     "<p>Akash founded FitMindFlows to make fitness feel like a lifestyle rather than a chore. With over a decade of coaching experience, he specialises in strength training, body recomposition and helping busy professionals build sustainable habits.</p>"),
    ("priyanshu-sharma", "Priyanshu Sharma", "Senior Strength & Conditioning Coach", "photo-1507003211169-0a1dd7228f2d", 8, ["Muscle gain", "Powerlifting basics", "Sports conditioning"], ["ISSA Certified Trainer", "CPR & First Aid"], 4.9,
     "<p>Priyanshu focuses on technique-first strength coaching. His members learn to lift safely and progress steadily, whether they are complete beginners or returning from injury.</p>"),
    ("kuldeep-singh", "Kuldeep Singh", "HIIT & Functional Training Coach", "photo-1472099645785-5658abf4ff4e", 7, ["HIIT", "Functional training", "Boxing conditioning"], ["NASM CPT", "Kettlebell Level 1"], 4.9,
     "<p>Kuldeep runs high-energy HIIT and functional classes that leave members exhausted and smiling. His sessions blend strength, cardio and coordination drills for total-body fitness.</p>"),
    ("ananya-verma", "Ananya Verma", "Yoga & Mobility Instructor", "photo-1494790108377-be9c29b29330", 9, ["Hatha yoga", "Mobility", "Breathwork"], ["RYT 500 Yoga Alliance", "Prenatal Yoga Certified"], 5.0,
     "<p>Ananya teaches yoga and mobility for desk workers and athletes alike. Her classes improve posture, reduce stiffness and teach simple breathing tools to manage stress.</p>"),
    ("meera-rathore", "Meera Rathore", "Nutrition & Weight-Loss Coach", "photo-1438761681033-6461ffad8d80", 6, ["Indian diet planning", "Weight loss", "Women's fitness"], ["Certified Nutrition Coach", "ACE Group Fitness"], 4.8,
     "<p>Meera builds practical Indian meal plans that fit real schedules and family kitchens. She supports members through fat loss, PCOS-friendly habits and post-pregnancy fitness.</p>"),
    ("rohit-chauhan", "Rohit Chauhan", "Zumba & Dance Fitness Instructor", "photo-1531746020798-e6953c6e8e04", 5, ["Zumba", "Dance cardio", "Group energy"], ["Zumba Licensed Instructor", "Group Fitness Certified"], 4.8,
     "<p>Rohit brings infectious energy to every dance class. Members who never thought they could dance find themselves laughing, sweating and coming back for more.</p>"),
]

TESTIMONIALS = [
    ("Rahul Mehta", "Software Engineer", "photo-1507003211169-0a1dd7228f2d", 5, "I lost 14 kg in five months following the personal training plan at the Jaisinghpura Khor branch. The coaches fixed my form, adjusted my diet and never let me skip. Best decision I made this year."),
    ("Sneha Gupta", "Marketing Manager", "photo-1494790108377-be9c29b29330", 5, "The yoga and stress relief classes changed how I handle work pressure. I sleep better and my back pain is almost gone. Ananya is a wonderful teacher."),
    ("Amit Sharma", "Business Owner", "photo-1500648767791-00dcc994a43e", 5, "Clean gym, great equipment and zero pressure to buy extras. The team explained every plan clearly before I paid. Highly recommended in Jaipur."),
    ("Pooja Rathore", "Chartered Accountant", "photo-1438761681033-6461ffad8d80", 5, "The nutrition coaching gave me a plan that works with home-cooked Indian food. I have more energy and finally lost the weight I gained after my pregnancy."),
    ("Vikram Singh", "Bank Officer", "photo-1472099645785-5658abf4ff4e", 4, "HIIT classes are tough but so much fun. Kuldeep keeps the energy high and the groups are small so you actually get attention."),
    ("Kavya Jain", "College Student", "photo-1544005313-94ddf0286df2", 5, "As a beginner I was nervous, but the free trial session put me at ease. The trainers were patient and built a simple plan for me."),
    ("Deepak Agarwal", "HR Head", "photo-1573496359142-b8d87734a5a2", 5, "We started a corporate wellness programme for our team. Attendance and morale both improved, and the workshops on stress were very well received."),
    ("Neha Saxena", "Homemaker", "photo-1531746020798-e6953c6e8e04", 5, "Zumba with Rohit is the highlight of my week. I have lost inches, made friends and I actually look forward to working out."),
]

FAQS = [
    ("home", "membership", "Can I try FitMindFlows before joining?", "<p>Yes. Book a free trial session on our website or call us. You will tour the facility, meet a coach and try a workout with no obligation.</p>"),
    ("home", "membership", "What are your gym timings?", "<p>Our branches are open Monday to Saturday from 5:30 am to 10:30 pm and Sunday from 7:00 am to 1:00 pm. Exact timings for each branch are shown on its location page.</p>"),
    ("pricing", "pricing", "How much does a gym membership cost?", "<p>Gym memberships start at INR 2,499 per month. Quarterly, half-yearly and annual plans reduce the monthly cost. See the Memberships page for current prices and offers.</p>"),
    ("pricing", "pricing", "Is GST included in the price?", "<p>Yes, all displayed plan prices include GST. Your invoice shows the taxable value and GST separately.</p>"),
    ("pricing", "pricing", "Can I freeze my membership?", "<p>Yes. Quarterly plans allow one freeze of up to 15 days and half-yearly and annual plans allow up to 30 days of freeze. You can request it from your member dashboard or at the front desk.</p>"),
    ("pricing", "pricing", "Do you offer refunds?", "<p>Please read our Refund Policy for details. In general, unused personal training sessions and eligible plans can be reviewed within the policy window. Contact the front desk for help.</p>"),
    ("home", "training", "Do you have personal trainers for beginners?", "<p>Absolutely. Our coaches are experienced with beginners and will start with an assessment, teach basic movement patterns and progress your plan safely.</p>"),
    ("home", "training", "Do you offer online personal training?", "<p>Yes. Our online coaching plan includes a custom programme, weekly video check-ins and chat support, ideal if you travel or prefer to train at home.</p>"),
    ("home", "classes", "How do I book a group class?", "<p>Log in to your member account, open Class Schedule, choose a class and tap Book. If a class is full you will be added to the waitlist automatically.</p>"),
    ("home", "nutrition", "Do you provide diet plans for vegetarians?", "<p>Yes. Our nutrition coaches create vegetarian, eggetarian, Jain and non-vegetarian plans using everyday Indian foods.</p>"),
    ("franchise", "franchise", "How can I open a FitMindFlows franchise?", "<p>Fill in the enquiry form on our Franchise page. Our team will share investment details, support model and next steps within two working days.</p>"),
    ("corporate", "corporate", "Do you run corporate wellness programmes?", "<p>Yes. We offer on-site sessions, stress workshops, fitness challenges and discounted employee memberships. Send a request from the Corporate page.</p>"),
]

GALLERY = [
    ("photo-1534438327276-14e5300c3a48", "Members training with barbells on the main strength floor", "jaisinghpura-khor", "gym-floor"),
    ("photo-1571019613454-1cb2f99b2d8b", "Wide view of the FitMindFlows training floor with racks and machines", "jaisinghpura-khor", "gym-floor"),
    ("photo-1540497077202-7c8a3999166f", "Dumbbell rack and weight benches ready for training", "jaisinghpura-khor", "equipment"),
    ("photo-1518611012118-696072aa579a", "Group HIIT class in the studio", "vaishali-nagar", "classes"),
    ("photo-1544367567-0f2fcb009e0b", "Yoga instructor guiding a stretching pose in the class studio", "vaishali-nagar", "classes"),
    ("photo-1571902943202-507ec2618e8f", "Cardio zone with treadmills and cross-trainers", "vaishali-nagar", "equipment"),
    ("photo-1517836357463-d25dfeac3438", "Coach demonstrating an exercise to a member", "malviya-nagar", "training"),
    ("photo-1581009146145-b5ef050c2e1e", "Personal trainer coaching a client one-on-one", "malviya-nagar", "training"),
    ("photo-1549060279-7e168fcee0c2", "Boxing conditioning session with heavy bags", "malviya-nagar", "classes"),
    ("photo-1526506118085-60ce8714f8c5", "Functional training area with kettlebells", None, "equipment"),
    ("photo-1548690312-e3b507d8c110", "Member finishing a strength set with a smile", None, "community"),
    ("photo-1583454110551-21f2fa2afe61", "Kettlebell swings during a functional class", None, "training"),
]

# weekday: 0=Mon
SCHEDULE = [
    # (program slug, title, weekdays, start, end, trainer slug, capacity, room)
    ("hiit-fat-burn", "HIIT Fat Burn", (0, 2, 4), (6, 30), (7, 15), "kuldeep-singh", 20, "Studio A"),
    ("yoga-mobility", "Morning Yoga Flow", (1, 3, 5), (7, 0), (8, 0), "ananya-verma", 18, "Studio B"),
    ("strength-training", "Strength Lab", (0, 3), (18, 30), (19, 30), "priyanshu-sharma", 16, "Main floor"),
    ("zumba-dance-fitness", "Zumba Party", (1, 4), (19, 0), (19, 50), "rohit-chauhan", 25, "Studio A"),
    ("pilates-core", "Pilates & Core", (2, 5), (8, 30), (9, 20), "ananya-verma", 15, "Studio B"),
    ("mind-stress-relief", "Stress Relief Reset", (2,), (20, 0), (20, 45), "ananya-verma", 20, "Studio B"),
    ("mma-boxing-conditioning", "Boxing Conditioning", (1, 3), (20, 0), (21, 0), "kuldeep-singh", 14, "Studio A"),
]


def block(kind: str, **data) -> dict:
    return {"type": kind, "id": f"{kind}-{abs(hash(kind)) % 10000}", "data": data}


def home_blocks() -> list[dict]:
    return [
        {"type": "hero", "id": "hero-1", "data": {
            "eyebrow": "Jaipur's mind + body fitness studio",
            "heading": "Train your body. Free your mind.",
            "subheading": "Personal training, small-group classes, nutrition and stress-relief programmes designed around your life in Jaipur.",
            "image": img("photo-1534438327276-14e5300c3a48", 2000), "image_alt": "Members training with weights at FitMindFlows Jaipur",
            "video_url": None, "primary_cta": {"label": "Book a free trial", "href": "/free-trial"},
            "secondary_cta": {"label": "View memberships", "href": "/memberships"}, "show_trial_form": True}},
        {"type": "stats", "id": "stats-1", "data": {"items": [
            {"label": "Happy members", "value": 2500, "suffix": "+"}, {"label": "Expert coaches", "value": 6, "suffix": ""},
            {"label": "Google rating", "value": 4.9, "suffix": "/5"}, {"label": "Classes every week", "value": 60, "suffix": "+"}]}},
        {"type": "programs", "id": "programs-1", "data": {"heading": "Programs for every goal", "subheading": "From strength to stress relief, find the training style that fits you.", "limit": 6, "featured_only": True}},
        {"type": "branches", "id": "branches-1", "data": {"heading": "Find a branch near you", "subheading": "Three convenient locations across Jaipur."}},
        {"type": "plans", "id": "plans-1", "data": {"heading": "Simple, transparent memberships", "subheading": "All prices include GST. No hidden fees.", "plan_types": ["gym"]}},
        {"type": "trainers", "id": "trainers-1", "data": {"heading": "Meet your coaches", "subheading": "Certified, experienced and genuinely invested in your progress.", "limit": 6}},
        {"type": "feature_grid", "id": "features-1", "data": {"heading": "Why members choose FitMindFlows", "items": [
            {"icon": "user-check", "title": "Coach-led, not crowd-led", "text": "Small groups and personal attention so you actually progress."},
            {"icon": "leaf", "title": "Mind and body together", "text": "Strength, mobility, breathwork and nutrition in one plan."},
            {"icon": "utensils", "title": "Indian nutrition coaching", "text": "Practical meal plans using food you already enjoy."},
            {"icon": "shield-check", "title": "Clean and safe", "text": "Hygienic floors, quality equipment and trained first-aiders."}]}},
        {"type": "testimonials", "id": "testimonials-1", "data": {"heading": "Real results from real members", "limit": 6, "show_google_rating": True}},
        {"type": "gallery", "id": "gallery-1", "data": {"heading": "Inside FitMindFlows", "limit": 8}},
        {"type": "app_download", "id": "app-1", "data": {"heading": "Book classes and track progress", "text": "Manage your membership, book classes, view workouts and track measurements from your member dashboard."}},
        {"type": "faq", "id": "faq-1", "data": {"heading": "Frequently asked questions", "page": "home", "limit": 6}},
        {"type": "cta", "id": "cta-1", "data": {"heading": "Ready to feel stronger and calmer?", "text": "Book a free trial session and meet your coach.", "cta": {"label": "Claim free trial", "href": "/free-trial"}}},
    ]


def rich(*paras: str) -> dict:
    return {"type": "richtext", "id": "richtext-1", "data": {"html": "".join(paras)}}


LEGAL = {
    "privacy": ("Privacy Policy", "Read how FitMindFlows collects, uses and protects your personal information including contact details, health data and payments.",
                "<h2>Information we collect</h2><p>We collect the details you provide when you enquire, sign up or purchase a membership: name, phone number, email, date of birth, emergency contact, health information you choose to share, and payment records. Card details are processed by our payment partner and are not stored on our servers.</p><h2>How we use your information</h2><p>We use it to provide and manage your membership, schedule classes, send receipts and reminders, improve our services and, with your consent, share offers. We never sell your personal data.</p><h2>Sharing</h2><p>We share information only with service providers who help us operate (payment gateway, SMS and email providers, hosting) and when required by law.</p><h2>Your rights</h2><p>You may request access, correction or deletion of your data by emailing fitmindflows@gmail.com. We keep records only as long as necessary for legal and accounting purposes.</p><h2>Security</h2><p>We use encryption in transit, hashed passwords and restricted access to protect your information.</p><h2>Contact</h2><p>FitMindFlows, 261 Shree Shiv Nagar, Nayla Road, Jaisinghpura Khor, Jaipur. Email fitmindflows@gmail.com, phone +91 8696610310.</p>"),
    "terms": ("Terms & Conditions", "Membership terms and conditions for FitMindFlows gyms in Jaipur: eligibility, payments, freezes, conduct, liability and cancellations.",
              "<h2>Membership</h2><p>Membership is personal and non-transferable unless the management approves a transfer in writing. Members must provide accurate information and be medically fit to exercise.</p><h2>Payments</h2><p>Fees are payable in advance. Prices include GST as stated on the invoice. Offers cannot be combined unless specified.</p><h2>Freeze and extension</h2><p>Freeze is available as per your plan and is subject to prior request. Frozen days extend the expiry date.</p><h2>Conduct and safety</h2><p>Members must follow staff instructions, re-rack weights and respect other members. Management may suspend membership for unsafe or abusive behaviour without refund.</p><h2>Liability</h2><p>Exercise carries inherent risk. Members train at their own risk and should consult a physician before starting a programme. FitMindFlows is not liable for loss of personal belongings.</p><h2>Changes</h2><p>We may update these terms; the latest version is always on this page.</p>"),
    "refund-policy": ("Refund & Cancellation Policy", "Understand when FitMindFlows memberships, personal training packages and classes can be cancelled, frozen, transferred or refunded.",
                      "<h2>Memberships</h2><p>Gym memberships are non-refundable once activated, but you may request a freeze or a one-time transfer as per your plan. If we are unable to provide services for an extended period, we will extend or refund the unused period.</p><h2>Personal training</h2><p>Unused personal training sessions may be refunded pro-rata within 7 days of purchase, minus a 10 percent processing fee. Sessions already taken are non-refundable.</p><h2>Duplicate or failed payments</h2><p>If you were charged twice or your payment failed but the amount was debited, contact us with the transaction id. Eligible refunds are processed to the original payment method within 7 to 10 working days.</p><h2>How to request</h2><p>Email fitmindflows@gmail.com or visit the front desk with your invoice number.</p>"),
}


async def seed_roles(db) -> dict[str, Role]:
    roles = {}
    for name, d in ROLE_DEFS.items():
        roles[name] = await upsert(db, Role, "name", {"name": name, "label": d["label"], "permissions": d["permissions"], "is_system": True})
    return roles


async def seed_users(db, roles):
    await upsert(db, User, "email", {"email": settings.seed_admin_email.lower(), "full_name": "Super Admin", "password_hash": hash_password(settings.seed_admin_password),
                                     "role_id": roles["super_admin"].id, "is_verified": True, "is_active": True})
    if settings.is_prod or NO_DEMO:
        return
    demo_pw = hash_password("Demo@12345")
    for email, name, role in (("sales@fitmindflows.com", "Sales Demo", "sales"), ("frontdesk@fitmindflows.com", "Front Desk Demo", "front_desk"),
                              ("editor@fitmindflows.com", "Content Editor Demo", "content_editor"), ("trainer@fitmindflows.com", "Trainer Demo", "trainer"),
                              ("accountant@fitmindflows.com", "Accountant Demo", "accountant"), ("member@fitmindflows.com", "Demo Member", "member")):
        await upsert(db, User, "email", {"email": email, "full_name": name, "password_hash": demo_pw, "role_id": roles[role].id, "is_verified": True})


async def seed_settings(db):
    items = {
        "site_name": ("FitMindFlows", "general"), "tagline": ("Train your body. Free your mind.", "general"),
        "site_description": ("FitMindFlows is a Jaipur gym and wellness studio offering personal training, group classes, nutrition and stress-relief programmes.", "general"),
        "logo": ({"light": "/images/FMFBlacklogo.svg", "dark": "/images/FMFwhitelogo.svg"}, "branding"),
        "brand": ({"accent": "#f99c00", "ink": "#0b0b0c", "surface": "#f5f5f7"}, "branding"),
        "contact": ({"phone": "+91 8696610310", "email": "fitmindflows@gmail.com", "whatsapp": settings.whatsapp_number,
                     "address": "261, Shree Shiv Nagar, Nayla Road, Jaisinghpura Khor, Jaipur, Rajasthan 302031", "city": "Jaipur"}, "contact"),
        "socials": ({"instagram": "https://www.instagram.com/fitmindflows", "facebook": "https://www.facebook.com/fitmindflows",
                     "youtube": "https://www.youtube.com/@fitmindflows", "linkedin": "https://www.linkedin.com/company/fitmindflows"}, "contact"),
        "opening_hours": (HOURS, "contact"), "whatsapp_number": (settings.whatsapp_number, "contact"),
        "gst_no": ("", "billing"), "invoice_footer": ("Thank you for choosing FitMindFlows. This is a computer-generated invoice.", "billing"),
        "integrations": ({"razorpay": bool(settings.razorpay_key_id), "google_login": bool(settings.google_client_id), "whatsapp_widget": True}, "integrations"),
        "seo.defaults": ({"title_template": "%s | FitMindFlows Jaipur", "title": "FitMindFlows | Gym, Personal Training & Wellness in Jaipur",
                          "description": "Join FitMindFlows in Jaipur for personal training, group classes, nutrition coaching and stress-relief programmes. Book a free trial today.",
                          "og_image": img("photo-1534438327276-14e5300c3a48", 1200), "twitter_handle": "@fitmindflows"}, "seo"),
        "home.sections_order": (["hero", "stats", "programs", "branches", "plans", "trainers", "feature_grid", "testimonials", "gallery", "app_download", "faq", "cta"], "home"),
        "top_bar_text": ("Free trial session this week - limited slots in Jaipur!", "general"),
        "analytics": ({"ga_id": "", "gtm_id": "", "meta_pixel_id": ""}, "integrations"),
        "referral_reward_days": (7, "referral"), "referral_welcome_discount_percent": (10, "referral"),
        "google_rating": ({"rating": 4.9, "review_count": 442, "url": "https://g.page/fitmindflows"}, "general"),
    }
    for key, (val, group) in items.items():
        await upsert(db, Setting, "key", {"key": key, "value": val, "group": group})


async def seed_catalog(db) -> dict:
    ams = {}
    for name, icon, desc in AMENITIES:
        ams[name] = await upsert(db, Amenity, "name", {"name": name, "icon": icon, "description": desc})
    branches = {}
    for i, b in enumerate(BRANCHES):
        t, d = b["seo"]
        row = await upsert(db, Branch, "slug", {
            "slug": b["slug"], "name": b["name"], "description": b["description"], "address": b["address"], "city": b["city"], "state": b["state"],
            "pincode": b["pincode"], "lat": b["lat"], "lng": b["lng"], "phone": b["phone"], "whatsapp": b["whatsapp"], "email": b["email"],
            "timings": HOURS, "gallery": [img(p) for p in b["gallery"]], "hero_image": img(b["hero"], 1800), "rating": b["rating"],
            "review_count": b["review_count"], "is_active": True, "sort": i, "seo": seo(t, d, img(b["hero"], 1200))})
        branches[b["slug"]] = row
        existing = set((await db.execute(select(branch_amenities.c.amenity_id).where(branch_amenities.c.branch_id == row.id))).scalars())
        for a in ams.values():
            if a.id not in existing:
                await db.execute(branch_amenities.insert().values(branch_id=row.id, amenity_id=a.id))
    programs = {}
    for i, (slug, title, cat, tag, pid, icon, dur, level, feat, desc, benefits) in enumerate(PROGRAMS):
        html = f"<p>{desc}</p><h2>Who is it for?</h2><p>{title} at FitMindFlows suits {level.lower()} members in Jaipur who want guidance, structure and a supportive community.</p><h2>What to expect</h2><ul>" + "".join(f"<li>{x}</li>" for x in benefits) + "</ul><p>Book a free trial to experience it before you commit.</p>"
        programs[slug] = await upsert(db, Program, "slug", {
            "slug": slug, "title": title, "tagline": tag, "description_html": html, "category": cat, "image": img(pid), "icon": icon, "benefits": benefits,
            "duration": dur, "level": level, "is_featured": feat, "is_active": True, "sort": i,
            "seo": seo(f"{title} in Jaipur | FitMindFlows", f"{tag} {desc}"[:158], img(pid, 1200))})
        existing = set((await db.execute(select(program_branches.c.branch_id).where(program_branches.c.program_id == programs[slug].id))).scalars())
        for b in branches.values():
            if b.id not in existing:
                await db.execute(program_branches.insert().values(program_id=programs[slug].id, branch_id=b.id))
    for i, (slug, name, ptype, price, mrp, days, popular, sessions, feats) in enumerate(PLANS):
        await upsert(db, Plan, "slug", {"slug": slug, "name": name, "description": f"{name}: " + ", ".join(feats[:2]) + ".", "price": price, "mrp": mrp, "duration_days": days,
                                        "plan_type": ptype, "features": feats, "is_popular": popular, "is_active": True, "sessions_included": sessions, "gst_percent": 18, "sort": i})
    trainers = {}
    for i, (slug, name, role, pid, exp, spec, certs, rating, bio) in enumerate(TRAINERS):
        trainers[slug] = await upsert(db, Trainer, "slug", {"slug": slug, "name": name, "photo": img(pid, 800), "bio_html": f"<p><strong>{role}</strong></p>{bio}",
                                                            "specialties": spec, "certifications": certs, "experience_years": exp, "instagram": "https://www.instagram.com/fitmindflows",
                                                            "rating": rating, "is_featured": i < 4, "is_active": True, "sort": i})
        existing = set((await db.execute(select(trainer_branches.c.branch_id).where(trainer_branches.c.trainer_id == trainers[slug].id))).scalars())
        for b in branches.values():
            if b.id not in existing:
                await db.execute(trainer_branches.insert().values(trainer_id=trainers[slug].id, branch_id=b.id))
    return {"branches": branches, "programs": programs, "trainers": trainers}


async def seed_templates(db, cat):
    n = (await db.execute(select(ClassTemplate.id).limit(1))).first()
    if n:
        return
    for branch in cat["branches"].values():
        for pslug, title, days, (sh, sm), (eh, em), tslug, cap, room in SCHEDULE:
            for wd in days:
                db.add(ClassTemplate(program_id=cat["programs"][pslug].id, branch_id=branch.id, trainer_id=cat["trainers"][tslug].id, title=title, weekday=wd,
                                     start_time=time(sh, sm), end_time=time(eh, em), capacity=cap, room=room))
    await db.flush()


async def seed_content(db, cat, roles):
    for i, (name, role, pid, rating, body) in enumerate(TESTIMONIALS):
        exists = (await db.execute(select(Testimonial.id).where(Testimonial.name == name, Testimonial.body == body))).first()
        if not exists:
            db.add(Testimonial(name=name, role=role, photo=img(pid, 200), rating=rating, body=body, is_featured=i < 6, is_active=True, source="google" if i % 2 == 0 else "manual",
                               branch_id=list(cat["branches"].values())[i % 3].id))
    for i, (page, category, q, a) in enumerate(FAQS):
        if not (await db.execute(select(Faq.id).where(Faq.question == q))).first():
            db.add(Faq(question=q, answer_html=a, category=category, page=page, sort=i, is_active=True))
    for i, (pid, alt, bslug, category) in enumerate(GALLERY):
        url = img(pid, 1200)
        if not (await db.execute(select(GalleryItem.id).where(GalleryItem.url == url))).first():
            db.add(GalleryItem(url=url, kind="image", caption=alt, alt=alt, branch_id=cat["branches"][bslug].id if bslug else None, category=category, sort=i))
    cats = {}
    for slug, name, desc in (("training", "Training", "Workout plans, technique and programming tips."), ("nutrition", "Nutrition", "Practical Indian nutrition and diet guidance."),
                             ("mind-wellness", "Mind & Wellness", "Stress, sleep, mobility and mental wellness."), ("gym-guides", "Gym Guides", "Buying guides and how-tos for gym-goers in Jaipur.")):
        cats[slug] = await upsert(db, BlogCategory, "slug", {"slug": slug, "name": name, "description": desc})
    author = (await db.execute(select(User).where(User.email == settings.seed_admin_email.lower()))).scalars().first()
    now = datetime.now(UTC)
    for i, p in enumerate(POSTS):
        words = len(" ".join(p["content"].replace("<", " <").split()).split())
        await upsert(db, BlogPost, "slug", {
            "slug": p["slug"], "title": p["title"], "excerpt": p["excerpt"], "content_html": p["content"].strip(), "cover_image": img(p["cover"], 1600), "cover_alt": p["cover_alt"],
            "category_id": cats[p["category"]].id, "tags": p["tags"], "author_id": author.id if author else None, "status": "published",
            "published_at": now - timedelta(days=3 + i * 6), "reading_minutes": max(3, round(words / 200)), "is_featured": i == 0,
            "seo": seo(p["seo_title"], p["seo_desc"], img(p["cover"], 1200), keywords=p["tags"])})
    # pages
    hero_seo = seo("FitMindFlows | Gym, Personal Training & Wellness in Jaipur", "Join FitMindFlows in Jaipur for personal training, group classes, nutrition coaching and stress-relief programmes. Book a free trial today.", img("photo-1534438327276-14e5300c3a48", 1200))
    pages = {
        "home": ("Home", home_blocks(), hero_seo),
        "about": ("About FitMindFlows", [
            {"type": "hero", "id": "hero-1", "data": {"heading": "Our story", "subheading": "Built in Jaipur to make fitness sustainable, supportive and joyful.", "image": img("photo-1571019613454-1cb2f99b2d8b", 2000), "image_alt": "FitMindFlows training floor"}},
            rich("<h2>Why FitMindFlows exists</h2><p>FitMindFlows started with a simple belief: training the body and calming the mind belong together. What began as personal coaching sessions in Jaipur has grown into a studio with strength training, group classes, nutrition coaching and mental-wellness programmes.</p><h2>How we coach</h2><p>We keep groups small, teach technique first and measure progress honestly. Every member receives an assessment, a plan and regular check-ins so you always know what to do next.</p><h2>Our values</h2><ul><li><strong>Coaching over crowding</strong> - personal attention for every member.</li><li><strong>Honest pricing</strong> - GST-inclusive prices and clear policies.</li><li><strong>Whole-person health</strong> - strength, mobility, nutrition and stress.</li></ul>"),
            {"type": "trainers", "id": "trainers-1", "data": {"heading": "Meet the team", "limit": 6}},
            {"type": "stats", "id": "stats-1", "data": {"items": [{"label": "Founded", "value": 2019, "suffix": ""}, {"label": "Branches", "value": 3, "suffix": ""}, {"label": "Members trained", "value": 2500, "suffix": "+"}]}},
            {"type": "cta", "id": "cta-1", "data": {"heading": "Come and meet us", "text": "Book a free trial and tour the studio.", "cta": {"label": "Book free trial", "href": "/free-trial"}}}],
            seo("About FitMindFlows | Jaipur Gym & Wellness Studio", "Learn the story, values and coaches behind FitMindFlows, a Jaipur fitness and wellness studio focused on strength, mobility, nutrition and calm.", img("photo-1571019613454-1cb2f99b2d8b", 1200))),
        "contact": ("Contact Us", [
            {"type": "richtext", "id": "richtext-1", "data": {"html": "<h1>Contact FitMindFlows</h1><p>Visit us at 261, Shree Shiv Nagar, Nayla Road, Jaisinghpura Khor, Jaipur. Call or WhatsApp +91 8696610310 or email fitmindflows@gmail.com. We reply within one working day.</p>"}},
            {"type": "branches", "id": "branches-1", "data": {"heading": "Our branches"}}, {"type": "faq", "id": "faq-1", "data": {"page": "home", "limit": 4, "heading": "Quick answers"}}],
            seo("Contact FitMindFlows | Gym in Jaipur", "Get in touch with FitMindFlows in Jaipur. Call, WhatsApp, email or visit our Jaisinghpura Khor studio. Book a free trial or ask about memberships.")),
        "corporate": ("Corporate Wellness", [
            {"type": "hero", "id": "hero-1", "data": {"heading": "Corporate wellness that people actually use", "subheading": "On-site sessions, stress workshops and discounted memberships for Jaipur companies.", "image": img("photo-1552674605-db6ffd4facb5", 2000), "image_alt": "Team running together outdoors", "primary_cta": {"label": "Request a proposal", "href": "#enquiry"}}},
            {"type": "feature_grid", "id": "features-1", "data": {"heading": "What we offer", "items": [
                {"icon": "building", "title": "On-site sessions", "text": "Desk mobility, yoga and strength classes at your office."}, {"icon": "brain", "title": "Stress workshops", "text": "Practical tools for focus, sleep and resilience."},
                {"icon": "trophy", "title": "Fitness challenges", "text": "Team step, habit and transformation challenges with leaderboards."}, {"icon": "badge-percent", "title": "Employee memberships", "text": "Discounted plans with flexible billing."}]}},
            {"type": "plans", "id": "plans-1", "data": {"heading": "Corporate plans", "plan_types": ["corporate"]}}, {"type": "faq", "id": "faq-1", "data": {"page": "corporate", "heading": "Corporate FAQs"}},
            {"type": "cta", "id": "cta-1", "data": {"heading": "Build a healthier team", "text": "Tell us about your company and we will design a programme.", "cta": {"label": "Enquire now", "href": "/corporate#enquiry"}}}],
            seo("Corporate Wellness Programs in Jaipur | FitMindFlows", "Boost employee health and productivity with FitMindFlows corporate wellness in Jaipur: on-site fitness, stress workshops, challenges and employee memberships.")),
        "franchise": ("Own a FitMindFlows Gym", [
            {"type": "hero", "id": "hero-1", "data": {"heading": "Own a FitMindFlows studio", "subheading": "Launch a coach-led mind and body fitness studio in your city with our proven playbook.", "image": img("photo-1540497077202-7c8a3999166f", 2000), "image_alt": "Modern gym floor", "primary_cta": {"label": "Apply for a franchise", "href": "#enquiry"}}},
            {"type": "feature_grid", "id": "features-1", "data": {"heading": "What you get", "items": [
                {"icon": "map-pin", "title": "Site and layout guidance", "text": "Location scoring, floor plans and equipment lists."}, {"icon": "graduation-cap", "title": "Coach training", "text": "Certification pathways and our coaching curriculum."},
                {"icon": "megaphone", "title": "Marketing engine", "text": "Local SEO, campaigns and a ready-made website and app."}, {"icon": "line-chart", "title": "Operations support", "text": "Software, reporting and ongoing mentoring."}]}},
            {"type": "faq", "id": "faq-1", "data": {"page": "franchise", "heading": "Franchise FAQs"}}],
            seo("FitMindFlows Franchise | Open a Gym in India", "Explore the FitMindFlows franchise opportunity: coach-led mind and body fitness studios with training, marketing and operations support.")),
    }
    for slug, (title, blocks, page_seo) in pages.items():
        await upsert(db, Page, "slug", {"slug": slug, "title": title, "blocks": blocks, "seo": page_seo, "status": "published"})
    for slug, (title, desc, html) in LEGAL.items():
        await upsert(db, Page, "slug", {"slug": slug, "title": title, "blocks": [rich(html)], "seo": seo(f"{title} | FitMindFlows", desc), "status": "published"})
    if not (await db.execute(select(Offer.id).where(Offer.title == "Free trial week"))).first():
        db.add(Offer(title="Free trial week", subtitle="Book a free trial session at any Jaipur branch. Limited slots each week.", cta_label="Claim free trial", cta_url="/free-trial", kind="top_bar", is_active=True,
                     starts_at=datetime.now(UTC) - timedelta(days=1), ends_at=datetime.now(UTC) + timedelta(days=365)))
        db.add(Offer(title="Monsoon offer: 10% off quarterly plan", subtitle="Use code WELCOME10 at checkout.", cta_label="View plans", cta_url="/memberships", kind="hero", is_active=True,
                     image=img("photo-1571019613454-1cb2f99b2d8b", 1600), starts_at=datetime.now(UTC) - timedelta(days=1), ends_at=datetime.now(UTC) + timedelta(days=120)))
    await upsert(db, Coupon, "code", {"code": "WELCOME10", "type": "percent", "value": 10, "max_discount": 1000, "min_amount": 1000, "usage_limit": 500, "plan_ids": [],
                                      "valid_from": datetime.now(UTC) - timedelta(days=1), "valid_to": datetime.now(UTC) + timedelta(days=365), "is_active": True})
    await upsert(db, Coupon, "code", {"code": "FLAT500", "type": "flat", "value": 500, "min_amount": 5000, "usage_limit": 100, "plan_ids": [], "is_active": True})
    for slug, title, dept, typ, desc in (
        ("fitness-coach-jaipur", "Fitness Coach (Strength & HIIT)", "Coaching", "Full-time", "<p>Lead small-group and personal training sessions, assess new members and build programmes. Requires a recognised certification and 2+ years of coaching experience.</p>"),
        ("front-desk-executive", "Front Desk & Membership Executive", "Operations", "Full-time", "<p>Welcome members, manage check-ins, explain plans and handle enquiries. Good communication in Hindi and English required.</p>")):
        await upsert(db, JobPosting, "slug", {"slug": slug, "title": title, "dept": dept, "location": "Jaipur, Rajasthan", "type": typ, "description_html": desc, "is_active": True})
    await upsert(db, SeoRedirect, "from_path", {"from_path": "/gym-blog", "to_path": "/blog", "code": 301})
    await upsert(db, SeoRedirect, "from_path", {"from_path": "/membership", "to_path": "/memberships", "code": 301})


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    async with SessionLocal() as db:
        roles = await seed_roles(db)
        await seed_users(db, roles)
        await seed_settings(db)
        cat = await seed_catalog(db)
        await seed_templates(db, cat)
        await seed_content(db, cat, roles)
        created = await generate_sessions(db, days=14)
        for u in (await db.execute(select(User).where(User.referral_code.is_(None)))).scalars().all():
            await ensure_referral_code(db, u)
        await db.commit()
    # seeded rows changed behind the API's back: drop its cached public GETs and tell the web app to refresh its ISR pages
    from app.core.cache import cache_invalidate
    from app.core.redis import reset_redis
    from app.services.common import _revalidate

    await cache_invalidate()
    await _revalidate([], [])
    await reset_redis()
    print(f"Seed complete. Class sessions created: {created}. Super admin: {settings.seed_admin_email}")


if __name__ == "__main__":
    asyncio.run(main())
