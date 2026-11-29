import React from 'react';
import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar
} from 'recharts';

const formatK = (value) => {
  if (!value) return '$0';
  return `$${(value / 1000).toFixed(1)}k`;
};

const CustomBarLabel = ({ x, y, width, value }) => {
  if (!value) return null;
  return (
    <text x={x + width + 10} y={y + 24} fill="#2D3748" fontSize="14px" fontWeight="bold">
      {formatK(value)}
    </text>
  );
};

const EmptyState = ({ label }) => (
  <div style={{ width: '100%', height: 350, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 14 }}>
    {label}
  </div>
);

const TimelineChart = ({ data }) => (
  <div style={{ backgroundColor: '#ffffff', padding: '24px', borderRadius: '24px', boxShadow: '0 4px 20px rgba(0,0,0,0.02)' }}>
    <h2 style={{ color: '#0F172A', fontSize: '19px', fontWeight: 'bold', marginBottom: '40px' }}>
      Total Revenue and Total Bookings By Month
    </h2>
    <div style={{ width: '100%', height: 350, position: 'relative' }}>
      {data.length === 0 ? (
        <EmptyState label="No booking data yet" />
      ) : (
        <>
          <div style={{ position: 'absolute', left: '-100px', top: '40%', transform: 'rotate(-90deg)', color: '#2D3748', fontSize: '13px', fontWeight: '500' }}>
            Total Revenue and Total Bookings
          </div>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 10, left: 20, bottom: 20 }}>
              <defs>
                <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#818CF8" stopOpacity={0.15}/>
                  <stop offset="95%" stopColor="#818CF8" stopOpacity={0.01}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" axisLine={{ stroke: '#CBD5E1' }} tickLine={false} tick={{ fill: '#718096', fontSize: 13 }} dy={10} />
              <YAxis tickFormatter={formatK} axisLine={false} tickLine={false} tick={{ fill: '#718096', fontSize: 13 }} dx={-10} />
              <Tooltip formatter={(value, name) => [name === 'revenue' ? formatK(value) : value, name === 'revenue' ? 'Total Revenue' : 'Total Bookings']} />
              <Legend verticalAlign="bottom" height={36} iconType="circle" formatter={(value) => <span style={{ color: '#718096', fontWeight: 500, fontSize: '14px', marginRight: '20px' }}>{value === 'revenue' ? 'Total Revenue' : 'Total Bookings'}</span>} />
              <Area name="revenue" type="monotone" dataKey="revenue" stroke="#6366F1" strokeWidth={2} fill="url(#colorRevenue)" dot={{ r: 4, stroke: '#6366F1', strokeWidth: 2, fill: '#E0E7FF' }} />
              <Line name="bookings" type="monotone" dataKey="bookings" stroke="#7C3AED" strokeWidth={2} dot={{ r: 4, stroke: '#7C3AED', strokeWidth: 2, fill: '#F5F3FF' }} />
            </ComposedChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
    <div style={{ textAlign: 'center', marginTop: '10px', color: '#2D3748', fontWeight: 'bold', fontSize: '14px' }}>Month</div>
  </div>
);

const PaymentMethodChart = ({ data }) => (
  <div style={{ backgroundColor: '#ffffff', padding: '24px', borderRadius: '24px', boxShadow: '0 4px 20px rgba(0,0,0,0.02)' }}>
    <h2 style={{ color: '#0F172A', fontSize: '19px', fontWeight: 'bold', marginBottom: '40px' }}>
      Revenue by Payment Method
    </h2>
    <div style={{ width: '100%', height: 350, position: 'relative' }}>
      {data.length === 0 ? (
        <EmptyState label="No data for this period" />
      ) : (
        <>
          <div style={{ position: 'absolute', left: '-55px', top: '30%', transform: 'rotate(-90deg)', color: '#2D3748', fontSize: '13px', fontWeight: '500' }}>
            Payment Method
          </div>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart layout="vertical" data={data} margin={{ top: 20, right: 60, left: 40, bottom: 20 }} barSize={36}>
              <XAxis type="number" tickFormatter={formatK} axisLine={false} tickLine={false} tick={{ fill: '#718096', fontSize: 13 }} dy={10} />
              <YAxis type="category" dataKey="method" axisLine={false} tickLine={false} tick={{ fill: '#718096', fontSize: 13 }} dx={-10} />
              <Tooltip formatter={(value) => [formatK(value), 'Revenue']} />
              <Bar dataKey="revenue" fill="#3B82F6" radius={[10, 10, 10, 10]} label={<CustomBarLabel />} />
            </BarChart>
          </ResponsiveContainer>
        </>
      )}
    </div>
    <div style={{ textAlign: 'center', marginTop: '10px', color: '#2D3748', fontWeight: 'bold', fontSize: '14px' }}>Sum of Revenue</div>
  </div>
);

const RevenueBookingsChart = ({ timelineData = [], paymentData = [] }) => {
  return (
    <div className="w-full bg-[#F8FAFC] p-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TimelineChart data={timelineData} />
        <PaymentMethodChart data={paymentData} />
      </div>
    </div>
  );
};

export default RevenueBookingsChart;
