import React, { useState } from 'react';
import TopSection from './TopSection';
import EmailVerificationForm from './EmailVerificationForm';
import OTPForm from './OTPForm';
import ResetPasswordForm from './ResetPasswordForm';
import SuccessModal from './SuccessModal';
import illustration from '../../assets/loginCruiseimg.png';
import { useNavigate, useLocation } from "react-router-dom";

const ForgotPasswordPage = () => {
  const location  = useLocation();
  const navigate  = useNavigate();

  // If coming from lockout security-question flow, OTP already sent → skip to step 2
  const fromLockout   = location.state?.fromLockout === true;
  const prefillEmail  = location.state?.email || '';

  const [step,  setStep]  = useState(fromLockout ? 2 : 1);
  const [email, setEmail] = useState(prefillEmail);

  // Back: email → login; OTP → email; new password → email (the code was
  // already used, so start again from the email — it stays filled in)
  const handleBack = () => {
    if (step === 1) {
      navigate("/login");
    } else if (step === 2 || step === 3) {
      setStep(1);
    }
  };

  return (
    <div className="h-dvh md:h-screen overflow-hidden bg-[#F7F9FC] flex flex-col lg:flex-row">

      {/* Left panel */}
      <div className="w-full lg:w-1/2 flex flex-col h-full overflow-y-auto relative">

        {/* Header */}
        <div className="flex-shrink-0 pt-6 sm:pt-[40px] pl-6 sm:pl-[40px] lg:pl-[111px]">
          <TopSection onBack={handleBack} showBack={step < 4} />
        </div>

        {/* Form */}
        <div className="flex-1 flex flex-col items-center lg:items-start justify-center px-6 sm:px-[40px] lg:px-0 lg:ml-[111px] py-8">
          {step === 1 && <EmailVerificationForm initialEmail={email} onGetOTP={(e) => { setEmail(e); setStep(2); }} />}
          {step === 2 && <OTPForm email={email} onVerify={() => setStep(3)} />}
          {(step === 3 || step === 4) && <ResetPasswordForm email={email} onReset={() => setStep(4)} />}
        </div>
      </div>

      {/* Success Modal */}
      {step === 4 && (
        <SuccessModal onLogin={() => navigate('/login')} />
      )}

      {/* Right panel — full height image like login page */}
      <div className="relative hidden lg:block lg:w-1/2 overflow-hidden">
        <img
          src={illustration}
          alt="Cruise ship"
          className="h-full w-full object-cover object-center"
        />
      </div>

    </div>
  );
};

export default ForgotPasswordPage;
