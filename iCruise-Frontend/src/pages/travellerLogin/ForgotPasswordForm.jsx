import React from 'react';
import { Mail } from 'lucide-react';
import logo from '../../assets/icruise-logo.png';

const ForgotPasswordForm = () => {
  return (
    <div className="flex flex-col items-center w-full max-w-[420px]">
      <img src={logo} alt="App Logo" className="w-[72px] h-[72px] mb-6 object-contain" />
      
      <h2 className="text-[32px] font-bold text-[#333333] mb-2 tracking-tight">Forgot Password</h2>
      <p className="text-[#6B7280] text-[15px] mb-8 text-center">
        Enter your registered email id to reset your Password
      </p>
      
      <div className="w-full mb-6">
        <label className="block text-left text-[13px] font-bold text-[#1F2937] mb-2">
          Email Address
        </label>
        <div className="relative flex items-center">
          <Mail className="absolute left-[14px] text-[#9CA3AF]" size={18} strokeWidth={2} />
          <input 
            type="email" 
            placeholder="you@institution.edu" 
            className="w-full bg-white border border-[#E5E7EB] rounded-[8px] py-[14px] pl-[44px] pr-[16px] text-[15px] text-[#374151] outline-none focus:ring-2 focus:ring-[#3B82F6] focus:border-transparent transition-all shadow-[0_2px_4px_rgba(0,0,0,0.02)] placeholder:text-[#9CA3AF]"
          />
        </div>
      </div>
      
      <button className="w-full bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium py-[14px] rounded-[8px] transition-colors text-[16px] shadow-[0_4px_10px_rgba(59,130,246,0.2)] active:scale-[0.99]">
        Reset Password
      </button>
    </div>
  );
};

export default ForgotPasswordForm;
