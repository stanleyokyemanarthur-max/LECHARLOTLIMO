import React, { useEffect, useState } from "react";
import { API_ORIGIN } from "../config/api";
import axios from "axios";
import PageHero from "../Components/PageHero";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { Mail, Phone, MapPin, Clock, Send } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

function Contact() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    number: "",
    subject: "",
    message: "",
  });

  const [loading, setLoading] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion) setMotionReady(true);
  }, [prefersReducedMotion]);

  const enableReveal = motionReady && !prefersReducedMotion;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    const trimmedForm = {
      name: form.name.trim(),
      email: form.email.trim(),
      number: form.number.trim(),
      subject: form.subject.trim(),
      message: form.message.trim(),
    };

    if (!trimmedForm.name || !trimmedForm.email || !trimmedForm.subject || !trimmedForm.message) {
      toast.error("Please fill in all required fields.");
      setLoading(false);
      return;
    }

    try {
      const res = await axios.post(
        `${API_ORIGIN}/api/contact`,
        trimmedForm
      );

      if (!res.data.success) {
        throw new Error("Your message could not be sent. Please try again.");
      }

      toast.success("Your message has been sent successfully!");
      setForm({ name: "", email: "", number: "", subject: "", message: "" });
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.message ||
          "Failed to send message. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const contactInfo = [
    { icon: MapPin, label: "Service Area", value: "Atlanta, Georgia" },
    { icon: Mail, label: "Email", value: "info@lecharlotlimousine.com", href: "mailto:info@lecharlotlimousine.com" },
    { icon: Clock, label: "Availability", value: "Daily, 24 hours" },
    { icon: Phone, label: "Call", value: "(404) 405-3738", href: "tel:+14044053738" },
  ];

  return (
    <>
      <ToastContainer
        position="top-right"
        autoClose={5000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="colored"
      />

      <main className="lc-page">
        <PageHero
          eyebrow="Contact"
          title="Let's plan your journey."
          description="Speak with our team about your trip, service area, or reservation details."
        />

        {/* Contact Info Cards */}
        <div className="lc-contact-grid mb-16">
          {contactInfo.map((item, i) => (
            <motion.div
              key={enableReveal ? `${i}-reveal` : i}
              initial={enableReveal ? { opacity: 0, y: 20 } : false}
              whileInView={enableReveal ? { opacity: 1, y: 0 } : undefined}
              viewport={{ once: true }}
              transition={enableReveal ? { delay: i * 0.1 } : undefined}
              className="lc-contact-card"
            >
              <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/10 flex items-center justify-center text-[#D4AF37] mb-4">
                <item.icon size={20} aria-hidden="true" />
              </div>
              <span className="lc-contact-card__number">{String(i + 1).padStart(2, "0")}</span>
              <h2 className="lc-contact-card__title">{item.label}</h2>
              {item.href ? (
                <a href={item.href} className="text-white/70 hover:text-[#D4AF37] transition-colors">
                  {item.value}
                </a>
              ) : (
                <p className="text-white/70">{item.value}</p>
              )}
            </motion.div>
          ))}
        </div>

        {/* Contact Form */}
        <section className="lc-contact-layout">
          <motion.div
            key={enableReveal ? "contact-form-reveal" : "contact-form-static"}
            initial={enableReveal ? { opacity: 0, x: -20 } : false}
            whileInView={enableReveal ? { opacity: 1, x: 0 } : undefined}
            viewport={{ once: true }}
          >
            <p className="lc-kicker mb-2">Send an enquiry</p>
            <h2 className="lc-section-title mb-8">How can we help?</h2>
            <form onSubmit={handleSubmit} className="space-y-5 contact-inputs" aria-busy={loading}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="contact-name" className="mb-2 block text-sm text-white/80">Name <span aria-hidden="true">*</span></label>
                  <input
                    id="contact-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={100}
                    value={form.name}
                    disabled={loading}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-lg border border-white/20 bg-[#181818] px-4 py-4 text-white placeholder:text-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="mb-2 block text-sm text-white/80">Email address <span aria-hidden="true">*</span></label>
                  <input
                    id="contact-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={form.email}
                    disabled={loading}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded-lg border border-white/20 bg-[#181818] px-4 py-4 text-white placeholder:text-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="contact-phone" className="mb-2 block text-sm text-white/80">Phone (optional)</label>
                  <input
                    id="contact-phone"
                    name="number"
                    type="tel"
                    autoComplete="tel"
                    maxLength={30}
                    value={form.number}
                    disabled={loading}
                    onChange={(e) => setForm({ ...form, number: e.target.value })}
                    className="w-full rounded-lg border border-white/20 bg-[#181818] px-4 py-4 text-white placeholder:text-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition"
                  />
                </div>
                <div>
                  <label htmlFor="contact-subject" className="mb-2 block text-sm text-white/80">Subject <span aria-hidden="true">*</span></label>
                  <input
                    id="contact-subject"
                    name="subject"
                    type="text"
                    required
                    maxLength={150}
                    value={form.subject}
                    disabled={loading}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    className="w-full rounded-lg border border-white/20 bg-[#181818] px-4 py-4 text-white placeholder:text-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="contact-message" className="mb-2 block text-sm text-white/80">Message <span aria-hidden="true">*</span></label>
                <textarea
                  id="contact-message"
                  name="message"
                  rows="5"
                  required
                  maxLength={5000}
                  value={form.message}
                  disabled={loading}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className="w-full rounded-lg border border-white/20 bg-[#181818] px-4 py-4 text-white placeholder:text-white/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] transition"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="lc-button lc-button--large w-full md:w-auto flex items-center gap-2"
              >
                {loading ? "Sending..." : "Submit"}
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </motion.div>

          <motion.aside
            key={enableReveal ? "contact-note-reveal" : "contact-note-static"}
            initial={enableReveal ? { opacity: 0, x: 12 } : false}
            whileInView={enableReveal ? { opacity: 1, x: 0 } : undefined}
            viewport={{ once: true }}
            className="lc-contact-note"
          >
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/10 flex items-center justify-center text-[#D4AF37] mb-4">
              <MapPin size={20} aria-hidden="true" />
            </div>
            <p className="lc-kicker">Le Charlot Limousine</p>
            <h2 className="lc-section-title mb-4">Atlanta, Georgia</h2>
            <p className="max-w-lg leading-7 text-white/75">
              We serve Atlanta and the surrounding metropolitan area. Contact
              our team to discuss pickup and destination details for your trip.
            </p>
            <a href="tel:+14044053738" className="lc-button lc-button--outline mt-6 inline-flex">
              <Phone size={18} aria-hidden="true" className="mr-2" />
              Call (404) 405-3738
            </a>
          </motion.aside>
        </section>
      </main>
    </>
  );
}

export default Contact;
