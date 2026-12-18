use num_bigint::BigInt;
use num_rational::BigRational;
use num_traits::{One, Signed, Zero};
use serde::de::{self, Visitor};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::fmt;
use std::ops::{Add, Div, Mul, Neg, Sub};
use std::str::FromStr;

/// Exact rational number used for all mechanics (mass, arm, torque, constants).
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Rat(pub BigRational);

impl Rat {
    pub fn new(num: i64, den: i64) -> Self {
        Rat(BigRational::new(BigInt::from(num), BigInt::from(den)))
    }
    pub fn zero() -> Self {
        Rat(BigRational::zero())
    }
    pub fn one() -> Self {
        Rat(BigRational::one())
    }
    pub fn is_zero(&self) -> bool {
        self.0.is_zero()
    }
    pub fn abs(&self) -> Self {
        Rat(self.0.abs())
    }
    pub fn to_f64(&self) -> f64 {
        use num_traits::ToPrimitive;
        let n = self.0.numer().to_f64().unwrap_or(f64::NAN);
        let d = self.0.denom().to_f64().unwrap_or(1.0);
        n / d
    }
    pub fn parse(raw: &str) -> Result<Self, String> {
        let s = raw.trim();
        if s.is_empty() {
            return Err("空的数值".into());
        }
        if let Some((a, b)) = s.split_once('/') {
            let n = BigInt::from_str(a.trim()).map_err(|_| format!("无法解析数值: {raw}"))?;
            let d = BigInt::from_str(b.trim()).map_err(|_| format!("无法解析数值: {raw}"))?;
            if d.is_zero() {
                return Err("分母不能为零".into());
            }
            return Ok(Rat(BigRational::new(n, d)));
        }
        if let Some((int_part, frac_part)) = s.split_once('.') {
            let neg = int_part.trim_start().starts_with('-');
            let int_digits = int_part.trim().trim_start_matches(['-', '+']);
            let frac_digits = frac_part.trim();
            if !int_digits.chars().all(|c| c.is_ascii_digit())
                || !frac_digits.chars().all(|c| c.is_ascii_digit())
            {
                return Err(format!("无法解析数值: {raw}"));
            }
            let mut digits = String::new();
            digits.push_str(if int_digits.is_empty() { "0" } else { int_digits });
            digits.push_str(frac_digits);
            let n = BigInt::from_str(&digits).map_err(|_| format!("无法解析数值: {raw}"))?;
            let n = if neg { -n } else { n };
            let d = BigInt::from(10u32).pow(frac_digits.len() as u32);
            return Ok(Rat(BigRational::new(n, d)));
        }
        let n = BigInt::from_str(s).map_err(|_| format!("无法解析数值: {raw}"))?;
        Ok(Rat(BigRational::from_integer(n)))
    }
    /// Human-friendly decimal when the rational terminates, otherwise `n/d`.
    pub fn decimal(&self) -> String {
        let n = self.0.numer();
        let d = self.0.denom().clone();
        let mut rest = d.clone();
        let mut twos = 0u32;
        let mut fives = 0u32;
        let two = BigInt::from(2u32);
        let five = BigInt::from(5u32);
        while (&rest % &two).is_zero() {
            rest /= &two;
            twos += 1;
        }
        while (&rest % &five).is_zero() {
            rest /= &five;
            fives += 1;
        }
        if rest != BigInt::one() {
            return format!("{}/{}", n, d);
        }
        let scale = twos.max(fives);
        let mut pow10 = BigInt::one();
        for _ in 0..scale {
            pow10 *= BigInt::from(10u32);
        }
        let scaled = n * (pow10.clone() / d);
        let negative = scaled < BigInt::zero();
        let mut digits = scaled.abs().to_string();
        if scale > 0 {
            while digits.len() <= scale as usize {
                digits.insert(0, '0');
            }
            let split = digits.len() - scale as usize;
            let (int_part, frac_part) = digits.split_at(split);
            let frac = frac_part.trim_end_matches('0');
            digits = if frac.is_empty() {
                int_part.to_string()
            } else {
                format!("{int_part}.{frac}")
            };
        }
        if negative && digits != "0" {
            format!("-{digits}")
        } else {
            digits
        }
    }
}

impl fmt::Display for Rat {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.decimal())
    }
}

impl Serialize for Rat {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.decimal())
    }
}

impl<'de> Deserialize<'de> for Rat {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct RatVisitor;
        impl<'de> Visitor<'de> for RatVisitor {
            type Value = Rat;
            fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                write!(f, "有理数（字符串或数字）")
            }
            fn visit_str<E: de::Error>(self, v: &str) -> Result<Rat, E> {
                Rat::parse(v).map_err(E::custom)
            }
            fn visit_i64<E: de::Error>(self, v: i64) -> Result<Rat, E> {
                Ok(Rat::new(v, 1))
            }
            fn visit_u64<E: de::Error>(self, v: u64) -> Result<Rat, E> {
                Ok(Rat::new(v as i64, 1))
            }
            fn visit_f64<E: de::Error>(self, v: f64) -> Result<Rat, E> {
                Rat::parse(&v.to_string()).map_err(E::custom)
            }
        }
        deserializer.deserialize_any(RatVisitor)
    }
}

impl Add for Rat {
    type Output = Rat;
    fn add(self, rhs: Rat) -> Rat {
        Rat(self.0 + rhs.0)
    }
}
impl Sub for Rat {
    type Output = Rat;
    fn sub(self, rhs: Rat) -> Rat {
        Rat(self.0 - rhs.0)
    }
}
impl Mul for Rat {
    type Output = Rat;
    fn mul(self, rhs: Rat) -> Rat {
        Rat(self.0 * rhs.0)
    }
}
impl Div for Rat {
    type Output = Rat;
    fn div(self, rhs: Rat) -> Rat {
        Rat(self.0 / rhs.0)
    }
}
impl Neg for Rat {
    type Output = Rat;
    fn neg(self) -> Rat {
        Rat(-self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_formats() {
        assert_eq!(Rat::parse("2.5").unwrap().decimal(), "2.5");
        assert_eq!(Rat::parse("3/2").unwrap().decimal(), "1.5");
        assert_eq!(Rat::parse("7").unwrap().decimal(), "7");
        assert_eq!(Rat::parse("-0.5").unwrap().decimal(), "-0.5");
        assert_eq!(Rat::parse("1/3").unwrap().decimal(), "1/3");
    }

    #[test]
    fn exact_arithmetic() {
        let a = Rat::parse("0.1").unwrap();
        let b = Rat::parse("0.2").unwrap();
        assert_eq!((a + b).decimal(), "0.3");
    }
}