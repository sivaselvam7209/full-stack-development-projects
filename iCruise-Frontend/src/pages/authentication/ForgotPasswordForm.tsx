// import { useState, useEffect, useRef } from "react";
// import { Button } from "@/components/ui/button";
// import { Input } from "@/components/ui/input";
// import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
// import { Mail, Lock, Eye, EyeOff } from "lucide-react";
// import Loginlogo from "@/assets/icruise-logo.png";
// import ThumbsUpImg from "@/assets/LoginThumbs.png";
// import PoppersImg from "../../assets/congrats-login.png";

// import { motion, AnimatePresence } from "framer-motion";
// import Confetti from "react-confetti";

// import { z } from "zod";
// import { useForm } from "react-hook-form";
// import { zodResolver } from "@hookform/resolvers/zod";

// import {
//   Form,
//   FormField,
//   FormItem,
//   FormControl,
//   FormMessage,
// } from "@/components/ui/form";

// /* ---------------- ZOD SCHEMAS ---------------- */

// const allowedDomains = [
//   "gmail.com", "yahoo.com", "zoho.com",
//   "outlook.com", "hotmail.com", "live.com",
//   "icloud.com", "me.com", "mac.com",
//   "thestackly.com",
// ];

// const emailSchema = z.object({
//   email: z
//     .string()
//     .trim()
//     .refine((val) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val), {
//       message: "Please enter a valid email address",
//     })
//     .refine((email) => {
//       const domain = email.split("@")[1]?.toLowerCase();
//       return allowedDomains.includes(domain);
//     }, { message: "Only valid addresses are allowed" }),
// });

// const passwordSchema = z
//   .object({
//     password: z
//       .string()
//       .min(8, "Password must be at least 8-12 characters")
//       .max(128),
//     confirmPassword: z.string(),
//   })
//   .refine((data) => data.password === data.confirmPassword, {
//     message: "Both Passwords must match",
//     path: ["confirmPassword"],
//   });

// type EmailFormValues = z.infer<typeof emailSchema>;
// type PasswordFormValues = z.infer<typeof passwordSchema>;

// interface ForgotPasswordFormProps {
//   onBackToLogin: () => void;
// }

// /* ---------------- CELEBRATION ILLUSTRATION ---------------- */
// const CelebrationThumbsUp = () => (
//   <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">

//     {/* Popper image — oversized so it bursts beyond the circle */}
//     <img
//       src={PoppersImg}
//       alt=""
//       aria-hidden="true"
//       className="absolute z-10 w-[160%] h-[160%] object-contain pointer-events-none"
//       style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
//     />

//     {/* Thumbs up image */}
//     <motion.img
//       src={ThumbsUpImg}
//       alt="Thumbs up"
//       className="relative z-20 w-20 h-20 object-contain"
//       initial={{ scale: 0, rotate: -20 }}
//       animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
//       transition={{
//         scale: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
//         rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
//         y: { duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut", delay: 0.8 },
//       }}
//     />
//   </div>
// );

// /* ---------------- MAIN COMPONENT ---------------- */
// const RESEND_SECONDS = 60;

// const ForgotPasswordForm = ({ onBackToLogin }: ForgotPasswordFormProps) => {
//   const [step, setStep] = useState<"email" | "otp" | "createPassword">("email");
//   const [otp, setOtp] = useState("");
//   const [showSuccess, setShowSuccess] = useState(false);
//   const [showPassword, setShowPassword] = useState(false);
//   const [showConfirmPassword, setShowConfirmPassword] = useState(false);

//   // ── Resend OTP timer ─────────────────────────────────────────────
//   const [timer, setTimer] = useState(RESEND_SECONDS);
//   const [canResend, setCanResend] = useState(false);
//   const [resendLoading, setResendLoading] = useState(false);
//   const [resendKey, setResendKey] = useState(0); // incremented to restart timer
//   const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

//   useEffect(() => {
//     if (step !== "otp") return;
//     setTimer(RESEND_SECONDS);
//     setCanResend(false);
//     intervalRef.current = setInterval(() => {
//       setTimer((prev) => {
//         if (prev <= 1) {
//           clearInterval(intervalRef.current!);
//           setCanResend(true);
//           return 0;
//         }
//         return prev - 1;
//       });
//     }, 1000);
//     return () => clearInterval(intervalRef.current!);
//   }, [step, resendKey]);

//   const emailForm = useForm<EmailFormValues>({
//     resolver: zodResolver(emailSchema),
//     mode: "all",
//     defaultValues: { email: "" },
//   });

//   const passwordForm = useForm<PasswordFormValues>({
//     resolver: zodResolver(passwordSchema),
//     mode: "all",
//     defaultValues: { password: "", confirmPassword: "" },
//   });

//   const isOtpDisabled = otp.length < 6;

//   const handleOtpChange = (value: string) => {
//     setOtp(value.replace(/\D/g, ""));
//   };

//   const handleEmailSubmit =async(data: EmailFormValues) => {
//     // console.log("Email submitted:", data.email);
//     // this method call the forget password 
//     try{
//       const response=await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/forgot-password`,{
//       method:'POST',
//       credentials:"include",
//       headers:{"Content-Type":"application/json",},
//       body:JSON.stringify(data),
//       });
//       const result=await response.json();
//       if (response.ok){
//          setStep("otp");
//       }
//       else{
//         alert(result.message||"Failed To Send OTP")
//       }
//     }
//     catch(error){
//       console.error(error);
//       alert("Email not registerd")
//     }
    
//   };
//   const handleResend = async () => {
//     if (!canResend || resendLoading) return;
//     setResendLoading(true);
//     try {
//       await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/forgot-password`, {
//         method: "POST",
//         credentials: "include",
//         headers: { "Content-Type": "application/json" },
//         body: JSON.stringify({ email: emailForm.getValues("email") }),
//       });
//       setOtp("");                    // clear OTP boxes
//       setResendKey((k) => k + 1);   // restart countdown
//     } catch { /* silent */ }
//     finally { setResendLoading(false); }
//   };

//   const handleVerifyOtp=async()=>{
//     try
//     {
//       const response=await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/verify-otp-forget-password`,{
//       method:'POST',
//       credentials:"include",
//       headers:{"Content-Type":"application/json"},
//       body:JSON.stringify({email:emailForm.getValues("email"),
//       otp:otp,
//     }),
//   });
//     //  console.log("Response status:", response.status);
//      const result=await response.json();
//      if (response.ok){
//       setStep("createPassword");
//      }
//      else{
//       alert(result.detail || "Invalid Otp")
//      }
//     }
//     catch(error){
//       console.error(error);
//       alert("Enter Correct OTP")
//     }
//   };

//   const handlePasswordSubmit =async (data: PasswordFormValues) => {
//     // console.log("Password changed:", data.password);
//    try{
//      const response=await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/reset-password`,{
//       method:"POST",
//       credentials:"include",
//       headers:{"Content-Type":"application/json"},
//       body:JSON.stringify({email:emailForm.getValues("email"),
//       new_password:data.password,
//       conform_password:data.confirmPassword,
//       }),
//      });
//      const result=await response.json();
//      if (response.ok){
//        setShowSuccess(true);
//      }else{
//       alert(result.detail || "Password Cant changes")
//      }
//    }
//    catch(error){
//     console.error(error);
//     alert("Server error");
//    }
    
//   };

//   return (
//     <>
//       {/* Header */}
//       <div className="mb-6 flex flex-col items-center text-center">
//         <img src={Loginlogo} alt="logo" className="h-12 w-12 rounded-xl mb-2" />
//         <h1 className="font-semibold" style={{ fontSize: "40px", lineHeight: "1.2", color: "#313131" }}>
//           {step === "email" && "Forgot Password"}
//           {step === "otp" && "Verify OTP"}
//           {step === "createPassword" && "Create New Password"}
//         </h1>
//         <p className="text-sm text-muted-foreground mt-1">
//           {step === "email" && "Enter your registered email id to recover your account"}
//           {step === "otp" && "Enter the OTP sent to your email"}
//           {step === "createPassword" &&
//             "Your new password must be different from previously used passwords"}
//         </p>
//       </div>

//       <div className="max-w-md space-y-4">
//         {/* EMAIL STEP */}
//         {step === "email" && (
//           <Form {...emailForm}>
//             <form onSubmit={emailForm.handleSubmit(handleEmailSubmit)} className="space-y-4">
//               <FormField
//                 control={emailForm.control}
//                 name="email"
//                 render={({ field }) => (
//                   <FormItem>
//                     <label className="text-xs font-semibold">Email Address</label>
//                     <div className="relative">
//                       <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
//                       <FormControl>
//                         <Input type="text" placeholder="example@gmail.com" className="pl-9" {...field} />
//                       </FormControl>
//                     </div>
//                     <FormMessage className="text-red-500 text-sm mt-1" />
//                   </FormItem>
//                 )}
//               />
//               <Button type="submit" variant="cruise" className="w-full" disabled={!emailForm.formState.isValid}>
//                 Get OTP
//               </Button>
//             </form>
//           </Form>
//         )}

//         {/* OTP STEP */}
//         {step === "otp" && (
//           <div>
//             <label className="text-xs font-semibold mb-1 block">Enter OTP Received</label>
//             <InputOTP maxLength={6} value={otp} onChange={handleOtpChange}>
//               <InputOTPGroup className="gap-2">
//                 {Array.from({ length: 6 }).map((_, index) => (
//                   <InputOTPSlot
//                     key={index}
//                     index={index}
//                     className="border border-black rounded-md w-10 h-10 text-center focus:border-primary focus:ring-1 focus:ring-primary"
//                   />
//                 ))}
//               </InputOTPGroup>
//             </InputOTP>
//             {/* <Button className="w-full mt-3" variant="cruise" disabled={isOtpDisabled} onClick={() => setStep("createPassword")}> */}
//             <Button className="w-full mt-3" variant="cruise" disabled={isOtpDisabled} onClick={handleVerifyOtp}>

//               Verify OTP
//             </Button>
//           </div>
//         )}

//         {/* PASSWORD STEP */}
//         {step === "createPassword" && (
//           <Form {...passwordForm}>
//             <form onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)} className="space-y-4">
//               <FormField
//                 control={passwordForm.control}
//                 name="password"
//                 render={({ field }) => (
//                   <FormItem>
//                     <label className="text-xs font-semibold">New Password</label>
//                     <div className="relative">
//                       <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
//                       <FormControl>
//                         <Input type={showPassword ? "text" : "password"} placeholder="••••••••" className="pl-9 pr-10" {...field} />
//                       </FormControl>
//                       <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
//                         {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
//                       </button>
//                     </div>
//                     <FormMessage className="text-red-500 text-sm mt-1" />
//                   </FormItem>
//                 )}
//               />
//               <FormField
//                 control={passwordForm.control}
//                 name="confirmPassword"
//                 render={({ field }) => (
//                   <FormItem>
//                     <label className="text-xs font-semibold">Confirm Password</label>
//                     <div className="relative">
//                       <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
//                       <FormControl>
//                         <Input type={showConfirmPassword ? "text" : "password"} placeholder="••••••••" className="pl-9 pr-10" {...field} />
//                       </FormControl>
//                       <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
//                         {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
//                       </button>
//                     </div>
//                     <FormMessage className="text-red-500 text-sm mt-1" />
//                   </FormItem>
//                 )}
//               />
//               <Button type="submit" variant="cruise" className="w-full" disabled={!passwordForm.formState.isValid}>
//                 Reset Password
//               </Button>
//             </form>
//           </Form>
//         )}
//       </div>

//       {/* SUCCESS MODAL */}
//       <AnimatePresence>
//         {showSuccess && (
//           <>
//             <Confetti numberOfPieces={220} recycle={false} gravity={0.18} />

//             <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
//               <motion.div
//                 initial={{ scale: 0.75, opacity: 0, y: 20 }}
//                 animate={{ scale: 1, opacity: 1, y: 0 }}
//                 exit={{ scale: 0.75, opacity: 0, y: 20 }}
//                 transition={{ duration: 0.35, ease: "easeOut" }}
//                 className="w-[360px] rounded-3xl bg-white px-8 py-10 text-center shadow-2xl"
//               >
//                 <h2 className="text-2xl font-extrabold text-gray-900 mb-1">
//                   Congratulations!
//                 </h2>
//                 <p className="text-sm text-muted-foreground mb-6">
//                   Your Password has been changed successfully.
//                 </p>

//                 <CelebrationThumbsUp />

//                 <p className="text-sm font-medium text-gray-700 mt-6 mb-5">
//                   Continue with login to view information
//                 </p>

//                 <Button className="w-full rounded-xl" variant="cruise" onClick={onBackToLogin}>
//                   Go to Login
//                 </Button>
//               </motion.div>
//             </div>
//           </>
//         )}
//       </AnimatePresence>
//     </>
//   );
// };

// export default ForgotPasswordForm;

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Mail, Lock, Eye, EyeOff, RefreshCw, ArrowLeft } from "lucide-react";
import Loginlogo from "@/assets/icruise-logo.png";
import ThumbsUpImg from "@/assets/LoginThumbs.png";
import PoppersImg from "../../assets/congrats-login.png";

import { motion, AnimatePresence } from "framer-motion";
import Confetti from "react-confetti";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  Form,
  FormField,
  FormItem,
  FormControl,
  FormMessage,
} from "@/components/ui/form";

/* ---------------- ZOD SCHEMAS ---------------- */

const allowedDomains = [
  // Common global
  "gmail.com","outlook.com","hotmail.com","live.com","msn.com",
  "yahoo.com","yahoo.co.in","yahoo.co.uk",
  "icloud.com","me.com","mac.com",
  "aol.com","protonmail.com","proton.me",
  "zoho.com","gmx.com","yandex.com","mail.com",
  // India
  "rediffmail.com","indiatimes.com","in.com",
  // Custom
  "thestackly.com",
];

const emailSchema = z.object({
  email: z
    .string()
    .trim()
    .refine((val) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val), {
      message: "Please enter a valid email address",
    })
    .refine((email) => {
      const domain = email.split("@")[1]?.toLowerCase();
      return allowedDomains.includes(domain);
    }, { message: "Only valid addresses are allowed" }),
});

const passwordSchema = z
  .object({
    password: z
      .string()
      .min(1, "Password is required.")
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must be under 128 characters.")
      .refine((v) => /[A-Z]/.test(v), { message: "Must contain at least one uppercase letter (A–Z)." })
      .refine((v) => /[a-z]/.test(v), { message: "Must contain at least one lowercase letter (a–z)." })
      .refine((v) => /[0-9]/.test(v), { message: "Must contain at least one number (0–9)." })
      .refine((v) => /[@$!%*?&]/.test(v), { message: "Must contain at least one special character (@$!%*?&)." }),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Both passwords must match.",
    path: ["confirmPassword"],
  });

type EmailFormValues = z.infer<typeof emailSchema>;
type PasswordFormValues = z.infer<typeof passwordSchema>;

interface ForgotPasswordFormProps {
  onBackToLogin: () => void;
}

/* ---------------- CELEBRATION ILLUSTRATION ---------------- */
const CelebrationThumbsUp = () => (
  <div className="relative flex items-center justify-center w-44 h-44 mx-auto overflow-visible">
    {/* Popper image — oversized so it bursts beyond the circle */}
    <img
      src={PoppersImg}
      alt=""
      aria-hidden="true"
      className="absolute z-10 w-[160%] h-[160%] object-contain pointer-events-none"
      style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
    />

    {/* Thumbs up image */}
    <motion.img
      src={ThumbsUpImg}
      alt="Thumbs up"
      className="relative z-20 w-20 h-20 object-contain"
      initial={{ scale: 0, rotate: -20 }}
      animate={{ scale: 1, rotate: 0, y: [0, -6, 0] }}
      transition={{
        scale: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
        rotate: { type: "spring", stiffness: 200, damping: 12, delay: 0.2 },
        y: { duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut", delay: 0.8 },
      }}
    />
  </div>
);

/* ---------------- MAIN COMPONENT ---------------- */
const RESEND_SECONDS = 60;

const ForgotPasswordForm = ({ onBackToLogin }: ForgotPasswordFormProps) => {
  const [step, setStep] = useState<"email" | "otp" | "createPassword">("email");
  const [otp, setOtp] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [apiError, setApiError] = useState("");
  const [otpError, setOtpError] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  // ── Resend OTP timer ─────────────────────────────────────────────
  const [timer, setTimer] = useState(RESEND_SECONDS);
  const [canResend, setCanResend] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendKey, setResendKey] = useState(0); // incremented to restart timer
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (step !== "otp") return;
    setTimer(RESEND_SECONDS);
    setCanResend(false);
    intervalRef.current = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          clearInterval(intervalRef.current!);
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(intervalRef.current!);
  }, [step, resendKey]);

  const emailForm = useForm<EmailFormValues>({
    resolver: zodResolver(emailSchema),
    mode: "all",
    defaultValues: { email: "" },
  });

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    mode: "all",
    defaultValues: { password: "", confirmPassword: "" },
  });

  // Back: OTP step → the email step (fix the address / get a new code);
  // email step or new-password step → the login form
  const handleBack = () => {
    setApiError("");
    setOtpError("");
    if (step === "otp") {
      setOtp("");
      setStep("email");
    } else {
      onBackToLogin();
    }
  };

  const isOtpComplete = otp.length === 6;
  const isOtpDisabled = !isOtpComplete;

  const handleOtpChange = (value: string) => {
    if (value && /\D/.test(value.slice(-1))) {
      setOtpError("OTP must contain digits only.");
      return;
    }
    setOtpError("");
    setOtp(value.replace(/\D/g, ""));
  };

  const handleEmailSubmit = async (data: EmailFormValues) => {
    setApiError("");
    try {
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/admin/forgot-password`, {
        method: 'POST',
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (response.ok) {
        setOtpSent(true);
        setTimeout(() => { setOtpSent(false); setStep("otp"); }, 1200);
      } else {
        setApiError(result.detail || "Failed to send OTP. Please try again.");
      }
    } catch (error) {
      console.error(error);
      setApiError("Server error. Please try again.");
    }
  };

  const handleResend = async () => {
    if (!canResend || resendLoading) return;
    setResendLoading(true);
    setOtpError(""); setApiError("");
    try {
      await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/admin/forgot-password`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailForm.getValues("email") }),
      });
      setOtp("");
      setResendKey((k) => k + 1);
    } catch { /* silent */ }
    finally { setResendLoading(false); }
  };

  const handleVerifyOtp = async () => {
    setApiError(""); setOtpError("");
    if (!isOtpComplete) {
      setOtpError("Please enter all 6 digits of the OTP.");
      return;
    }
    try {
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/verify-otp-forget-password`, {
        method: 'POST',
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailForm.getValues("email"), otp }),
      });
      const result = await response.json();
      if (response.ok) {
        setStep("createPassword");
      } else {
        setApiError(result.detail || "Invalid OTP. Please try again.");
      }
    } catch (error) {
      console.error(error);
      setApiError("Server error. Please try again.");
    }
  };

  const handlePasswordSubmit = async (data: PasswordFormValues) => {
    setApiError("");
    try {
      const response = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/admin/reset-password`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailForm.getValues("email"),
          new_password: data.password,
          conform_password: data.confirmPassword,
        }),
      });
      const result = await response.json();
      if (response.ok) {
        setShowSuccess(true);
      } else {
        setApiError(result.detail || "Failed to reset password. Please try again.");
      }
    } catch (error) {
      console.error(error);
      setApiError("Server error. Please try again.");
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleBack}
        className="mb-4 inline-flex items-center gap-2 rounded-md text-sm font-medium text-gray-700 hover:text-gray-950 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full border border-gray-400">
          <ArrowLeft className="h-3.5 w-3.5" />
        </span>
        {step === "otp" ? "Back" : "Back to Login"}
      </button>

      {/* Header */}
      <div className="mb-6 flex flex-col items-center text-center">
        <img src={Loginlogo} alt="logo" className="h-12 w-12 rounded-xl mb-2" />
        <h1 className="font-semibold" style={{ fontSize: "40px", lineHeight: "1.2", color: "#313131" }}>
          {step === "email" && "Forgot Password"}
          {step === "otp" && "Verify OTP"}
          {step === "createPassword" && "Create New Password"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {step === "email" && "Enter your registered email id to recover your account"}
          {step === "otp" && "Enter the OTP sent to your email"}
          {step === "createPassword" &&
            "Your new password must be different from previously used passwords"}
        </p>
      </div>

      <div className="max-w-md space-y-4">
        {/* EMAIL STEP */}
        {step === "email" && (
          <Form {...emailForm}>
            <form onSubmit={emailForm.handleSubmit(handleEmailSubmit)} className="space-y-4">
              <FormField
                control={emailForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <label className="text-xs font-semibold">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <FormControl>
                        <Input type="text" placeholder="example@gmail.com" className="pl-9" {...field} />
                      </FormControl>
                    </div>
                    <FormMessage className="text-red-500 text-sm mt-1" />
                  </FormItem>
                )}
              />
              {otpSent && (
                <div className="flex items-center gap-2 bg-green-50 border border-green-300 rounded-lg px-3 py-2">
                  <span className="text-green-600 font-bold">✓</span>
                  <p className="text-green-700 text-sm font-medium">OTP sent successfully! Redirecting…</p>
                </div>
              )}
              {apiError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  <p className="text-red-500 text-sm">{apiError}</p>
                </div>
              )}
              <Button type="submit" variant="cruise" className="w-full" disabled={!emailForm.formState.isValid || otpSent}>
                Get OTP
              </Button>
            </form>
          </Form>
        )}

        {/* OTP STEP */}
        {step === "otp" && (
          <div>
            <label className="text-xs font-semibold mb-1 block">Enter OTP Received</label>
            <InputOTP maxLength={6} value={otp} onChange={handleOtpChange}>
              <InputOTPGroup className="gap-2">
                {Array.from({ length: 6 }).map((_, index) => (
                  <InputOTPSlot
                    key={index}
                    index={index}
                    className={`border rounded-md w-10 h-10 text-center focus:ring-1 focus:ring-primary ${otpError ? "border-red-400" : "border-black"}`}
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>
            {otpError && <p className="text-red-500 text-xs mt-2">{otpError}</p>}
            
            {/* Resend OTP Section with Timer */}
            <div className="mt-4 text-center">
              {canResend ? (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={handleResend}
                  disabled={resendLoading}
                  className="text-primary hover:text-primary/80 hover:no-underline p-0 h-auto font-normal"
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${resendLoading ? 'animate-spin' : ''}`} />
                  {resendLoading ? "Sending..." : "Resend OTP"}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Resend code in {timer} seconds
                </p>
              )}
            </div>

            {apiError && (
              <div className="mt-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <p className="text-red-500 text-sm">{apiError}</p>
              </div>
            )}
            <Button
              className="w-full mt-3"
              variant="cruise"
              disabled={isOtpDisabled}
              onClick={handleVerifyOtp}
            >
              Verify OTP
            </Button>
          </div>
        )}

        {/* PASSWORD STEP */}
        {step === "createPassword" && (
          <Form {...passwordForm}>
            <form onSubmit={passwordForm.handleSubmit(handlePasswordSubmit)} className="space-y-4">
              <FormField
                control={passwordForm.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <label className="text-xs font-semibold">New Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <FormControl>
                        <Input type={showPassword ? "text" : "password"} placeholder="••••••••" className="pl-9 pr-10" {...field} />
                      </FormControl>
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <FormMessage className="text-red-500 text-sm mt-1" />
                  </FormItem>
                )}
              />
              <FormField
                control={passwordForm.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <label className="text-xs font-semibold">Confirm Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <FormControl>
                        <Input type={showConfirmPassword ? "text" : "password"} placeholder="••••••••" className="pl-9 pr-10" {...field} />
                      </FormControl>
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <FormMessage className="text-red-500 text-sm mt-1" />
                  </FormItem>
                )}
              />
              {apiError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  <p className="text-red-500 text-sm">{apiError}</p>
                </div>
              )}
              <Button type="submit" variant="cruise" className="w-full" disabled={!passwordForm.formState.isValid}>
                Reset Password
              </Button>
            </form>
          </Form>
        )}
      </div>

      {/* SUCCESS MODAL */}
      <AnimatePresence>
        {showSuccess && (
          <>
            <Confetti numberOfPieces={220} recycle={false} gravity={0.18} />

            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
              <motion.div
                initial={{ scale: 0.75, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.75, opacity: 0, y: 20 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="w-[360px] rounded-3xl bg-white px-8 py-10 text-center shadow-2xl"
              >
                <h2 className="text-2xl font-extrabold text-gray-900 mb-1">
                  Congratulations!
                </h2>
                <p className="text-sm text-muted-foreground mb-6">
                  Your Password has been changed successfully.
                </p>

                <CelebrationThumbsUp />

                <p className="text-sm font-medium text-gray-700 mt-6 mb-5">
                  Continue with login to view information
                </p>

                <Button className="w-full rounded-xl" variant="cruise" onClick={onBackToLogin}>
                  Go to Login
                </Button>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

export default ForgotPasswordForm;